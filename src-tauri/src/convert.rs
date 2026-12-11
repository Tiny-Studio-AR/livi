//! Imágenes a PDF y compresión simple de PDF: se recomprimen las fotos de adentro.

use std::io::{Read, Write};

use flate2::Compression;
use flate2::write::ZlibEncoder;
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView};
use lopdf::{Dictionary, Document, Object, Stream, dictionary};
use serde::Deserialize;

use crate::images::{self, Format};
use crate::jobs::JobError;
use crate::winimage;

/// Ancho de página A4 en puntos: cada imagen ocupa una página de ese ancho.
const PAGE_WIDTH: f32 = 595.28;

fn zlib(bytes: &[u8]) -> Result<Vec<u8>, JobError> {
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
    encoder.write_all(bytes).map_err(|_| JobError::Encode)?;
    encoder.finish().map_err(|_| JobError::Encode)
}

/// Cuántos canales declara un JPG en su encabezado: 1 gris, 3 color, 4 CMYK.
fn jpeg_channels(bytes: &[u8]) -> Option<u8> {
    let mut at = 2;
    while at + 4 <= bytes.len() {
        if bytes[at] != 0xFF {
            return None;
        }
        let marker = bytes[at + 1];
        if marker == 0xFF {
            at += 1;
            continue;
        }
        // Marcadores sin longitud.
        if (0xD0..=0xD8).contains(&marker) || marker == 0x01 {
            at += 2;
            continue;
        }
        // Los SOF traen el tamaño y los canales; C4, C8 y CC son otra cosa.
        if (0xC0..=0xCF).contains(&marker) && !matches!(marker, 0xC4 | 0xC8 | 0xCC) {
            return bytes.get(at + 9).copied();
        }
        let length = usize::from(u16::from_be_bytes([bytes[at + 2], bytes[at + 3]]));
        if marker == 0xDA || length < 2 {
            return None;
        }
        at += 2 + length;
    }
    None
}

/// Calidad de una foto que hay que volver a armar para meterla en un PDF.
const PHOTO_QUALITY: u8 = 90;

/// Cómo entra una imagen en un PDF.
#[derive(Debug, PartialEq)]
enum Embed {
    /// Los bytes del JPG, tal cual.
    Original,
    /// Una foto que hay que rearmar: vuelve a JPG de alta calidad.
    Photo,
    /// Capturas, logos, texto: sin pérdida.
    Lossless,
}

/// Un JPG derecho entra tal cual: sin perder calidad ni sumar peso. Uno en CMYK no
/// (el lector lo mostraría con los colores cambiados) y uno girado tampoco: se
/// rearman. Igual que una foto HEIC o AVIF. Sin pérdida pesarían varias veces más
/// que el original, así que vuelven a JPG.
fn embed_for(
    source: Option<Format>,
    heif: bool,
    upright: bool,
    opaque: bool,
    channels: Option<u8>,
) -> Embed {
    let jpg = source == Some(Format::Jpg);
    if jpg && upright && opaque && matches!(channels, Some(1 | 3)) {
        Embed::Original
    } else if opaque && (jpg || heif) {
        Embed::Photo
    } else {
        Embed::Lossless
    }
}

/// La imagen lista para ir adentro de un PDF.
fn image_stream(bytes: &[u8]) -> Result<(Stream, u32, u32), JobError> {
    let decoded = images::decode(bytes)?;
    let (width, height) = decoded.image.dimensions();
    let opaque = !decoded.image.color().has_alpha();
    let base = dictionary! {
        "Type" => "XObject",
        "Subtype" => "Image",
        "Width" => width as i64,
        "Height" => height as i64,
        "BitsPerComponent" => 8,
    };
    let channels = jpeg_channels(bytes);
    let heif = winimage::sniff(bytes).is_some();
    let embed = embed_for(decoded.source, heif, decoded.upright, opaque, channels);
    if embed == Embed::Original {
        let mut dict = base;
        let space = if channels == Some(1) {
            "DeviceGray"
        } else {
            "DeviceRGB"
        };
        dict.set("ColorSpace", space);
        dict.set("Filter", "DCTDecode");
        let mut stream = Stream::new(dict, bytes.to_vec());
        stream.allows_compression = false;
        return Ok((stream, width, height));
    }
    let mut dict = base;
    dict.set("ColorSpace", "DeviceRGB");
    if embed == Embed::Photo {
        let jpeg = images::to_jpeg(&decoded.image, PHOTO_QUALITY)?;
        dict.set("Filter", "DCTDecode");
        let mut stream = Stream::new(dict, jpeg);
        stream.allows_compression = false;
        return Ok((stream, width, height));
    }
    // El resto va sin pérdida: RGB comprimido, sobre blanco.
    let rgb = images::flatten(&decoded.image);
    dict.set("Filter", "FlateDecode");
    let mut stream = Stream::new(dict, zlib(rgb.as_raw())?);
    stream.allows_compression = false;
    Ok((stream, width, height))
}

/// Un PDF con una página por imagen, en el orden recibido.
pub fn images_to_pdf(inputs: &[Vec<u8>]) -> Result<Vec<u8>, JobError> {
    let mut document = Document::with_version("1.7");
    let pages_id = document.new_object_id();
    let mut kids = Vec::new();
    for bytes in inputs {
        let (stream, width, height) = image_stream(bytes)?;
        let image = document.add_object(stream);
        let page_height = PAGE_WIDTH * height as f32 / width.max(1) as f32;
        let content = format!("q {PAGE_WIDTH} 0 0 {page_height} 0 0 cm /Im0 Do Q");
        let contents = document.add_object(Stream::new(dictionary! {}, content.into_bytes()));
        let page = document.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), PAGE_WIDTH.into(), page_height.into()],
            "Resources" => dictionary! { "XObject" => dictionary! { "Im0" => image } },
            "Contents" => contents,
        });
        kids.push(Object::Reference(page));
    }
    if kids.is_empty() {
        return Err(JobError::Read);
    }
    document.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Count" => kids.len() as i64,
            "Kids" => kids,
        }),
    );
    let catalog = document.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
    document.trailer.set("Root", catalog);
    document.compress();
    crate::pdf::write(&mut document)
}

fn is_pdf(bytes: &[u8]) -> bool {
    let head = &bytes[..bytes.len().min(1024)];
    head.windows(5).any(|window| window == b"%PDF-")
}

/// Junta PDF e imágenes en un solo PDF, en el orden recibido. Cada imagen ocupa una página.
pub fn join(inputs: &[Vec<u8>]) -> Result<Vec<u8>, JobError> {
    if inputs.iter().all(|input| is_pdf(input)) {
        return crate::pdf::merge(inputs);
    }
    if !inputs.iter().any(|input| is_pdf(input)) {
        return images_to_pdf(inputs);
    }
    // Las imágenes seguidas van juntas a un PDF; después se une todo.
    let mut parts = Vec::new();
    for group in inputs.chunk_by(|a, b| is_pdf(a) == is_pdf(b)) {
        if is_pdf(&group[0]) {
            parts.extend(group.iter().cloned());
        } else {
            parts.push(images_to_pdf(group)?);
        }
    }
    crate::pdf::merge(&parts)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PdfLevel {
    /// Se nota poco: fotos hasta 2400 px.
    Balanced,
    /// Lo más liviano que sigue leyéndose bien: fotos hasta 1600 px.
    Smallest,
}

impl PdfLevel {
    fn settings(self) -> (u32, u8) {
        match self {
            PdfLevel::Balanced => (2400, 78),
            PdfLevel::Smallest => (1600, 60),
        }
    }
}

fn name<'a>(dict: &'a Dictionary, key: &[u8]) -> Option<&'a [u8]> {
    dict.get(key).and_then(Object::as_name).ok()
}

/// Cuántos canales tiene el espacio de color: RGB, gris o un perfil ICC de 3 o 1.
fn channels(document: &Document, space: &Object) -> Option<u8> {
    match space {
        Object::Name(name) if name == b"DeviceRGB" => Some(3),
        Object::Name(name) if name == b"DeviceGray" => Some(1),
        Object::Array(parts)
            if parts.first().and_then(|p| p.as_name().ok()) == Some(b"ICCBased") =>
        {
            let profile = parts.get(1)?.as_reference().ok()?;
            let stream = document.get_object(profile).ok()?.as_stream().ok()?;
            match stream.dict.get(b"N").and_then(Object::as_i64).ok()? {
                3 => Some(3),
                1 => Some(1),
                _ => None,
            }
        }
        Object::Reference(id) => channels(document, document.get_object(*id).ok()?),
        _ => None,
    }
}

/// Decodifica una foto del PDF si es de las que se pueden tocar sin riesgo:
/// 8 bits, RGB o gris (o su perfil ICC), sin decodificación especial.
fn photo(document: &Document, stream: &Stream) -> Option<DynamicImage> {
    let dict = &stream.dict;
    if name(dict, b"Subtype") != Some(b"Image")
        || dict
            .get(b"ImageMask")
            .and_then(Object::as_bool)
            .unwrap_or(false)
        || dict.has(b"Decode")
        // Una máscara por color depende de valores exactos: recomprimir la rompería.
        || matches!(dict.get(b"Mask"), Ok(Object::Array(_)))
        || dict.get(b"BitsPerComponent").and_then(Object::as_i64).ok() != Some(8)
    {
        return None;
    }
    let gray = channels(document, dict.get(b"ColorSpace").ok()?)? == 1;
    let width = dict.get(b"Width").and_then(Object::as_i64).ok()? as u32;
    let height = dict.get(b"Height").and_then(Object::as_i64).ok()? as u32;
    if width == 0 || height == 0 || u64::from(width) * u64::from(height) > 80_000_000 {
        return None;
    }
    match name(dict, b"Filter") {
        Some(b"DCTDecode") => {
            let image =
                image::load_from_memory_with_format(&stream.content, image::ImageFormat::Jpeg)
                    .ok()?;
            (image.dimensions() == (width, height)).then_some(image)
        }
        Some(b"FlateDecode") => {
            let expected = u64::from(width) * u64::from(height) * if gray { 1 } else { 3 };
            let raw = if dict.has(b"DecodeParms") {
                // Con predictor PNG: lopdf lo deshace.
                stream.decompressed_content().ok()?
            } else {
                let mut raw = Vec::new();
                flate2::read::ZlibDecoder::new(stream.content.as_slice())
                    .take(expected + 1)
                    .read_to_end(&mut raw)
                    .ok()?;
                raw
            };
            if raw.len() as u64 != expected {
                return None;
            }
            if gray {
                image::GrayImage::from_raw(width, height, raw).map(DynamicImage::ImageLuma8)
            } else {
                image::RgbImage::from_raw(width, height, raw).map(DynamicImage::ImageRgb8)
            }
        }
        _ => None,
    }
}

/// Baja el peso recomprimiendo las fotos grandes de adentro. Texto y dibujos no se tocan.
pub fn compress_pdf(bytes: &[u8], level: PdfLevel) -> Result<Vec<u8>, JobError> {
    let mut document = Document::load_mem(bytes).map_err(|_| JobError::Decode)?;
    if document.is_encrypted() && document.decrypt("").is_err() {
        return Err(JobError::Locked);
    }
    let (max_side, quality) = level.settings();
    let ids: Vec<_> = document.objects.keys().copied().collect();
    for id in ids {
        let Some(Object::Stream(stream)) = document.objects.get(&id) else {
            continue;
        };
        // Las chicas no valen la pena: íconos, logos.
        if stream.content.len() < 40_000 {
            continue;
        }
        let Some(mut image) = photo(&document, stream) else {
            continue;
        };
        let (width, height) = image.dimensions();
        if width.max(height) > max_side {
            image = image.resize(max_side, max_side, FilterType::Lanczos3);
        }
        // Una foto en gris sigue en gris: su espacio de color tiene un solo canal.
        let encoded = if matches!(image, DynamicImage::ImageLuma8(_)) {
            let mut out = Vec::new();
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality)
                .encode_image(&image.to_luma8())
                .map(|_| out)
                .map_err(|_| JobError::Encode)
        } else {
            images::to_jpeg(&image, quality)
        };
        let Ok(jpeg) = encoded else {
            continue;
        };
        if jpeg.len() >= stream.content.len() {
            continue;
        }
        let (new_width, new_height) = image.dimensions();
        // El espacio de color (y su perfil ICC) se mantiene: los colores no cambian.
        let mut dict = stream.dict.clone();
        dict.set("Width", new_width as i64);
        dict.set("Height", new_height as i64);
        dict.set("Filter", "DCTDecode");
        dict.remove(b"DecodeParms");
        // El JPG nuevo es YCbCr estándar.
        dict.remove(b"ColorTransform");
        dict.set("Length", jpeg.len() as i64);
        let mut replacement = Stream::new(dict, jpeg);
        replacement.allows_compression = false;
        document.objects.insert(id, Object::Stream(replacement));
    }
    document.prune_objects();
    document.compress();
    crate::pdf::write(&mut document)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgb, RgbImage};

    fn photo_bytes(width: u32, height: u32, format: image::ImageFormat) -> Vec<u8> {
        // Ruido suave: pesa como una foto de verdad.
        let image = RgbImage::from_fn(width, height, |x, y| {
            let n = (x * 7919 + y * 104_729) % 251;
            Rgb([(x % 256) as u8, (n % 256) as u8, (y % 256) as u8])
        });
        let mut out = Vec::new();
        DynamicImage::ImageRgb8(image)
            .write_to(&mut std::io::Cursor::new(&mut out), format)
            .unwrap();
        out
    }

    #[test]
    fn images_become_one_page_each_in_order() {
        let jpg = photo_bytes(400, 300, image::ImageFormat::Jpeg);
        let png = photo_bytes(200, 400, image::ImageFormat::Png);
        let pdf = images_to_pdf(&[jpg.clone(), png]).unwrap();
        let document = Document::load_mem(&pdf).unwrap();
        let pages: Vec<_> = document.get_pages().into_values().collect();
        assert_eq!(pages.len(), 2);
        let height = |page| {
            let dict = document.get_dictionary(page).unwrap();
            let media = dict.get(b"MediaBox").unwrap().as_array().unwrap();
            media[3].as_float().unwrap()
        };
        // Apaisada, después vertical: el alto de cada página sigue a su imagen.
        assert!((height(pages[0]) - PAGE_WIDTH * 0.75).abs() < 0.5);
        assert!((height(pages[1]) - PAGE_WIDTH * 2.0).abs() < 0.5);
        // El JPG entra sin recomprimir.
        let embedded = document
            .objects
            .values()
            .filter_map(|o| o.as_stream().ok())
            .any(|s| s.content == jpg);
        assert!(embedded);
    }

    #[test]
    fn a_photo_that_must_be_rebuilt_goes_in_as_jpg_not_lossless() {
        let jpg = Some(Format::Jpg);
        assert_eq!(embed_for(jpg, false, true, true, Some(3)), Embed::Original);
        // Girada por el celular, o en CMYK: se rearma, pero sigue siendo una foto.
        assert_eq!(embed_for(jpg, false, false, true, Some(3)), Embed::Photo);
        assert_eq!(embed_for(jpg, false, true, true, Some(4)), Embed::Photo);
        // HEIC y AVIF llegan sin formato propio o con uno que el PDF no lleva.
        assert_eq!(embed_for(None, true, false, true, None), Embed::Photo);
        assert_eq!(
            embed_for(Some(Format::Avif), true, false, true, None),
            Embed::Photo
        );
        // Una captura no se toca, y una foto con transparencia tampoco.
        assert_eq!(
            embed_for(Some(Format::Png), false, true, true, None),
            Embed::Lossless
        );
        assert_eq!(embed_for(None, true, false, false, None), Embed::Lossless);
    }

    /// Un JPG con la marca de "girar 90°" que dejan los celulares (EXIF, orientación 6).
    fn rotated_jpg(width: u32, height: u32) -> Vec<u8> {
        let jpg = photo_bytes(width, height, image::ImageFormat::Jpeg);
        let exif: [u8; 34] = [
            0xFF, 0xE1, 0x00, 0x20, b'E', b'x', b'i', b'f', 0, 0, b'I', b'I', 0x2A, 0, 8, 0, 0, 0,
            1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0,
        ];
        [&jpg[..2], &exif[..], &[0, 0][..], &jpg[2..]].concat()
    }

    #[test]
    fn a_rotated_photo_enters_the_pdf_upright_and_still_as_a_jpg() {
        let rotated = rotated_jpg(400, 300);
        let pdf = images_to_pdf(std::slice::from_ref(&rotated)).unwrap();
        let document = Document::load_mem(&pdf).unwrap();
        let image = document
            .objects
            .values()
            .filter_map(|object| object.as_stream().ok())
            .find(|stream| stream.dict.has(b"Width"))
            .unwrap();
        let number = |key: &[u8]| image.dict.get(key).unwrap().as_i64().unwrap();
        assert_eq!((number(b"Width"), number(b"Height")), (300, 400));
        assert_eq!(
            image.dict.get(b"Filter").unwrap().as_name().unwrap(),
            b"DCTDecode"
        );
        assert_ne!(image.content, rotated);
    }

    #[test]
    fn reads_how_many_channels_a_jpg_has() {
        let color = photo_bytes(40, 30, image::ImageFormat::Jpeg);
        assert_eq!(jpeg_channels(&color), Some(3));
        // SOI, un APP0 vacío y un SOF0 de 4 canales: lo que guarda un programa de imprenta.
        let cmyk = [
            0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x02, 0xFF, 0xC0, 0x00, 0x14, 0x08, 0x00, 0x10, 0x00,
            0x10, 0x04,
        ];
        assert_eq!(jpeg_channels(&cmyk), Some(4));
        assert_eq!(jpeg_channels(b"no es un jpg"), None);
    }

    #[test]
    fn compress_shrinks_big_photos_and_keeps_pages() {
        let png = photo_bytes(3000, 2000, image::ImageFormat::Png);
        let heavy = images_to_pdf(&[png]).unwrap();
        let light = compress_pdf(&heavy, PdfLevel::Smallest).unwrap();
        assert!(
            light.len() * 2 < heavy.len(),
            "{} -> {}",
            heavy.len(),
            light.len()
        );
        let document = Document::load_mem(&light).unwrap();
        assert_eq!(document.get_pages().len(), 1);
        let image = document
            .objects
            .values()
            .filter_map(|o| o.as_stream().ok())
            .find(|s| name(&s.dict, b"Subtype") == Some(b"Image"))
            .unwrap();
        assert_eq!(image.dict.get(b"Width").unwrap().as_i64().unwrap(), 1600);
    }

    #[test]
    fn gray_photos_stay_gray() {
        let gray = image::GrayImage::from_fn(2400, 1800, |x, y| {
            // Degradé con un poco de grano: se comporta como una foto.
            let grain = (x.wrapping_mul(2_654_435_761) ^ y.wrapping_mul(40_503)) >> 13;
            image::Luma([((x + y) / 20 % 200 + grain % 24) as u8])
        });
        let mut document = Document::with_version("1.7");
        let raw = zlib(gray.as_raw()).unwrap();
        let mut stream = Stream::new(
            dictionary! {
                "Type" => "XObject", "Subtype" => "Image", "Width" => 2400, "Height" => 1800,
                "ColorSpace" => "DeviceGray", "BitsPerComponent" => 8, "Filter" => "FlateDecode",
            },
            raw,
        );
        stream.allows_compression = false;
        let image = document.add_object(stream);
        let pages = document.new_object_id();
        let page = document.add_object(dictionary! {
            "Type" => "Page", "Parent" => pages,
            "Resources" => dictionary! { "XObject" => dictionary! { "Im0" => image } },
            "MediaBox" => vec![0.into(), 0.into(), 600.into(), 450.into()],
        });
        document.objects.insert(
            pages,
            Object::Dictionary(dictionary! {
                "Type" => "Pages", "Kids" => vec![page.into()], "Count" => 1,
            }),
        );
        let catalog = document.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages });
        document.trailer.set("Root", catalog);
        let mut bytes = Vec::new();
        document.save_to(&mut bytes).unwrap();

        let light = compress_pdf(&bytes, PdfLevel::Balanced).unwrap();
        let result = Document::load_mem(&light).unwrap();
        let photo = result
            .objects
            .values()
            .filter_map(|o| o.as_stream().ok())
            .find(|s| name(&s.dict, b"Subtype") == Some(b"Image"))
            .unwrap();
        assert_eq!(name(&photo.dict, b"Filter"), Some(&b"DCTDecode"[..]));
        let decoded = image::load_from_memory(&photo.content).unwrap();
        assert!(matches!(decoded, DynamicImage::ImageLuma8(_)));
    }

    #[test]
    fn compress_refuses_what_is_not_a_pdf() {
        assert!(matches!(
            compress_pdf(b"hola", PdfLevel::Balanced),
            Err(JobError::Decode)
        ));
    }

    #[test]
    fn joins_pdfs_and_images_in_order() {
        let pdf = crate::pdf::tests::sample(2);
        let photo = photo_bytes(40, 30, image::ImageFormat::Jpeg);
        let out = join(&[photo.clone(), pdf, photo]).unwrap();
        let document = Document::load_mem(&out).unwrap();
        // Las fotos van primera y última: son las páginas sin texto.
        let texts: Vec<String> = (1..=4)
            .map(|n| {
                let text = document.extract_text(&[n]).unwrap_or_default();
                text.trim().to_owned()
            })
            .collect();
        assert_eq!(document.get_pages().len(), 4);
        assert_eq!(texts, ["", "1", "2", ""]);
    }
}
