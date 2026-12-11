//! Procesamiento de imágenes: decodifica, endereza según EXIF, achica y codifica.
//! Funciones puras sobre bytes; el disco y los hilos los maneja `jobs`.

use std::io::Cursor;

use image::imageops::FilterType;
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageFormat, ImageReader, Rgb, RgbImage};
use serde::Deserialize;

use crate::jobs::JobError;
use crate::winimage;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    Jpg,
    Png,
    Webp,
    Avif,
}

impl Format {
    pub fn extension(self) -> &'static str {
        match self {
            Format::Jpg => "jpg",
            Format::Png => "png",
            Format::Webp => "webp",
            Format::Avif => "avif",
        }
    }

    fn from_image_format(format: ImageFormat) -> Option<Self> {
        match format {
            ImageFormat::Jpeg => Some(Format::Jpg),
            ImageFormat::Png => Some(Format::Png),
            ImageFormat::WebP => Some(Format::Webp),
            ImageFormat::Avif => Some(Format::Avif),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageOptions {
    /// `None` mantiene el formato de origen.
    pub format: Option<Format>,
    /// 1 a 100. PNG lo ignora: siempre es sin pérdida.
    pub quality: u8,
    /// Lado mayor máximo en píxeles. Nunca agranda.
    pub max_side: Option<u32>,
}

pub struct Encoded {
    pub bytes: Vec<u8>,
    pub format: Format,
    /// Mismo formato y mismo tamaño que el original: solo cambia el peso.
    pub same_shape: bool,
}

/// Imagen derecha según su EXIF y el formato del que vino, si Livi lo escribe.
pub struct Decoded {
    pub image: DynamicImage,
    pub source: Option<Format>,
    /// La orientación ya venía bien: los bytes del original se pueden reusar.
    pub upright: bool,
}

/// Una imagen abierta y derecha, la haya leído la librería o Windows.
struct Opened {
    image: DynamicImage,
    source: Option<Format>,
    /// En qué se guarda cuando el formato de origen no se escribe: una foto HEIC
    /// va a JPG; BMP, GIF y TIFF, a PNG.
    fallback: Format,
    upright: bool,
    icc: Option<Vec<u8>>,
}

fn open(input: &[u8]) -> Result<Opened, JobError> {
    if let Some(container) = winimage::sniff(input) {
        return Ok(Opened {
            image: winimage::decode(input)?,
            source: container.format(),
            fallback: Format::Jpg,
            // Windows la entrega ya girada y en sRGB: los bytes del original no se reusan.
            upright: false,
            icc: None,
        });
    }
    let reader = ImageReader::new(Cursor::new(input))
        .with_guessed_format()
        .map_err(|_| JobError::Read)?;
    let detected = reader.format().ok_or(JobError::Unsupported)?;
    let mut decoder = reader.into_decoder().map_err(|_| JobError::Unsupported)?;
    let orientation = decoder.orientation().map_err(|_| JobError::Decode)?;
    let icc = decoder.icc_profile().ok().flatten();
    let mut image = DynamicImage::from_decoder(decoder).map_err(|_| JobError::Decode)?;
    image.apply_orientation(orientation);
    Ok(Opened {
        image,
        source: Format::from_image_format(detected),
        fallback: Format::Png,
        upright: orientation == image::metadata::Orientation::NoTransforms,
        icc,
    })
}

pub fn decode(input: &[u8]) -> Result<Decoded, JobError> {
    let opened = open(input)?;
    Ok(Decoded {
        image: opened.image,
        source: opened.source,
        upright: opened.upright,
    })
}

/// JPG sin transparencia (lo transparente queda blanco).
pub fn to_jpeg(image: &DynamicImage, quality: u8) -> Result<Vec<u8>, JobError> {
    encode(image, Format::Jpg, quality, None)
}

/// El perfil de color se conserva si es RGB y la imagen es a color: una foto de
/// celular en P3 sale con los mismos tonos. Uno de imprenta (CMYK) ya no le
/// corresponde a lo que se guarda.
fn rgb_profile<'a>(icc: &'a [u8], image: &DynamicImage) -> Option<&'a [u8]> {
    (image.color().has_color() && icc.get(16..20) == Some(&b"RGB "[..])).then_some(icc)
}

/// Agrega el perfil de color a un WebP. El formato simple no tiene dónde llevarlo:
/// pasa al extendido (VP8X), con el perfil adelante de la imagen.
fn webp_with_icc(webp: &[u8], icc: &[u8], width: u32, height: u32) -> Vec<u8> {
    const ICC_FLAG: u8 = 0x20;
    if webp.len() < 20 || &webp[..4] != b"RIFF" || &webp[8..12] != b"WEBP" {
        return webp.to_vec();
    }
    let mut out = Vec::with_capacity(webp.len() + icc.len() + 27);
    out.extend_from_slice(&webp[..12]);
    let image = if &webp[12..16] == b"VP8X" && webp.len() >= 30 {
        out.extend_from_slice(&webp[12..30]);
        out[20] |= ICC_FLAG;
        &webp[30..]
    } else {
        out.extend_from_slice(b"VP8X");
        out.extend_from_slice(&10u32.to_le_bytes());
        out.extend_from_slice(&[ICC_FLAG, 0, 0, 0]);
        out.extend_from_slice(&(width.max(1) - 1).to_le_bytes()[..3]);
        out.extend_from_slice(&(height.max(1) - 1).to_le_bytes()[..3]);
        &webp[12..]
    };
    out.extend_from_slice(b"ICCP");
    out.extend_from_slice(&(icc.len() as u32).to_le_bytes());
    out.extend_from_slice(icc);
    // Los bloques van de a pares de bytes.
    if icc.len() % 2 == 1 {
        out.push(0);
    }
    out.extend_from_slice(image);
    let size = (out.len() - 8) as u32;
    out[4..8].copy_from_slice(&size.to_le_bytes());
    out
}

pub fn process(input: &[u8], options: &ImageOptions) -> Result<Encoded, JobError> {
    let Opened {
        mut image,
        source,
        fallback,
        icc,
        ..
    } = open(input)?;

    let resized = match options.max_side {
        Some(max) if image.width().max(image.height()) > max => {
            image = image.resize(max, max, FilterType::Lanczos3);
            true
        }
        _ => false,
    };

    let format = options.format.or(source).unwrap_or(fallback);
    let profile = icc.as_deref().and_then(|icc| rgb_profile(icc, &image));
    let bytes = encode(&image, format, options.quality.clamp(1, 100), profile)?;
    Ok(Encoded {
        bytes,
        format,
        same_shape: source == Some(format) && !resized,
    })
}

/// `icc` es el perfil de color a conservar. AVIF todavía no lo lleva.
fn encode(
    image: &DynamicImage,
    format: Format,
    quality: u8,
    icc: Option<&[u8]>,
) -> Result<Vec<u8>, JobError> {
    let mut out = Vec::new();
    match format {
        Format::Jpg => {
            let rgb = flatten(image);
            let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality);
            if let Some(icc) = icc {
                let _ = encoder.set_icc_profile(icc.to_vec());
            }
            encoder.encode_image(&rgb).map_err(|_| JobError::Encode)?;
        }
        Format::Png => {
            let mut encoder = image::codecs::png::PngEncoder::new(&mut out);
            if let Some(icc) = icc {
                let _ = encoder.set_icc_profile(icc.to_vec());
            }
            image
                .write_with_encoder(encoder)
                .map_err(|_| JobError::Encode)?;
            out = oxipng::optimize_from_memory(&out, &oxipng::Options::from_preset(2))
                .map_err(|_| JobError::Encode)?;
        }
        Format::Webp => {
            let rgba = image.to_rgba8();
            let encoded = webp::Encoder::from_rgba(&rgba, rgba.width(), rgba.height())
                .encode_simple(false, quality as f32)
                .map_err(|_| JobError::Encode)?;
            out = match icc {
                Some(icc) => webp_with_icc(&encoded, icc, rgba.width(), rgba.height()),
                None => encoded.to_vec(),
            };
        }
        Format::Avif => {
            let rgba = image.to_rgba8();
            image::codecs::avif::AvifEncoder::new_with_speed_quality(&mut out, 6, quality)
                .write_image(
                    &rgba,
                    rgba.width(),
                    rgba.height(),
                    image::ExtendedColorType::Rgba8,
                )
                .map_err(|_| JobError::Encode)?;
        }
    }
    Ok(out)
}

/// JPG no tiene transparencia: lo transparente queda blanco, no negro.
pub fn flatten(image: &DynamicImage) -> RgbImage {
    if !image.color().has_alpha() {
        return image.to_rgb8();
    }
    let rgba = image.to_rgba8();
    RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
        let [r, g, b, a] = rgba.get_pixel(x, y).0;
        let blend = |c: u8| ((c as u16 * a as u16 + 255 * (255 - a as u16)) / 255) as u8;
        Rgb([blend(r), blend(g), blend(b)])
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};

    fn png(width: u32, height: u32, alpha: u8) -> Vec<u8> {
        let image = RgbaImage::from_fn(width, height, |x, y| {
            Rgba([(x % 256) as u8, (y % 256) as u8, 120, alpha])
        });
        let mut out = Vec::new();
        image::codecs::png::PngEncoder::new(&mut out)
            .write_image(&image, width, height, image::ExtendedColorType::Rgba8)
            .unwrap();
        out
    }

    fn dimensions(bytes: &[u8]) -> (u32, u32) {
        let image = image::load_from_memory(bytes).unwrap();
        (image.width(), image.height())
    }

    /// Depende de la extensión AV1 de Windows: donde falta, alcanza con que lo diga.
    #[test]
    fn an_avif_opens_again_or_says_what_is_missing() {
        let avif = ImageOptions {
            format: Some(Format::Avif),
            quality: 80,
            max_side: None,
        };
        let saved = process(&png(64, 32, 255), &avif).unwrap();
        match open(&saved.bytes) {
            Ok(opened) => {
                assert_eq!((opened.image.width(), opened.image.height()), (64, 32));
                assert_eq!(opened.source, Some(Format::Avif));
            }
            Err(error) => assert_eq!(error, JobError::Codec),
        }
    }

    #[test]
    fn resize_keeps_proportion_and_never_enlarges() {
        let source = png(400, 200, 255);
        let small = ImageOptions {
            format: None,
            quality: 80,
            max_side: Some(100),
        };
        let out = process(&source, &small).unwrap();
        assert_eq!(dimensions(&out.bytes), (100, 50));
        assert!(!out.same_shape);

        let big = ImageOptions {
            format: None,
            quality: 80,
            max_side: Some(4000),
        };
        let out = process(&source, &big).unwrap();
        assert_eq!(dimensions(&out.bytes), (400, 200));
        assert!(out.same_shape);
    }

    #[test]
    fn converts_to_every_format() {
        let source = png(64, 48, 255);
        for format in [Format::Jpg, Format::Png, Format::Webp, Format::Avif] {
            let options = ImageOptions {
                format: Some(format),
                quality: 70,
                max_side: None,
            };
            let out = process(&source, &options).unwrap();
            assert_eq!(out.format, format);
            assert!(!out.bytes.is_empty());
            if format != Format::Avif {
                assert_eq!(dimensions(&out.bytes), (64, 48));
            }
        }
    }

    #[test]
    fn transparent_pixels_turn_white_in_jpg() {
        let source = png(8, 8, 0);
        let options = ImageOptions {
            format: Some(Format::Jpg),
            quality: 95,
            max_side: None,
        };
        let out = process(&source, &options).unwrap();
        let pixel = image::load_from_memory(&out.bytes)
            .unwrap()
            .to_rgb8()
            .get_pixel(4, 4)
            .0;
        assert!(pixel.iter().all(|&c| c > 240), "{pixel:?}");
    }

    /// Un perfil de mentira: lo que importa es que diga de qué espacio de color es.
    fn profile(space: &[u8; 4]) -> Vec<u8> {
        let mut icc = vec![7u8; 131];
        icc[16..20].copy_from_slice(space);
        icc
    }

    fn photo_with_profile(icc: &[u8]) -> Vec<u8> {
        let image = RgbImage::from_fn(32, 24, |x, y| Rgb([x as u8 * 8, y as u8 * 10, 90]));
        let mut out = Vec::new();
        let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 90);
        encoder.set_icc_profile(icc.to_vec()).unwrap();
        encoder.encode_image(&image).unwrap();
        out
    }

    fn profile_of(bytes: &[u8]) -> Option<Vec<u8>> {
        ImageReader::new(Cursor::new(bytes))
            .with_guessed_format()
            .unwrap()
            .into_decoder()
            .unwrap()
            .icc_profile()
            .unwrap()
    }

    #[test]
    fn a_photo_keeps_its_color_profile() {
        let icc = profile(b"RGB ");
        let source = photo_with_profile(&icc);
        for format in [Format::Jpg, Format::Png, Format::Webp] {
            let options = ImageOptions {
                format: Some(format),
                quality: 80,
                max_side: None,
            };
            let out = process(&source, &options).unwrap();
            assert_eq!(profile_of(&out.bytes), Some(icc.clone()), "{format:?}");
            assert_eq!(dimensions(&out.bytes), (32, 24), "{format:?}");
        }
    }

    #[test]
    fn a_print_profile_is_left_out() {
        let source = photo_with_profile(&profile(b"CMYK"));
        let options = ImageOptions {
            format: Some(Format::Jpg),
            quality: 80,
            max_side: None,
        };
        let out = process(&source, &options).unwrap();
        assert_eq!(profile_of(&out.bytes), None);
    }

    #[test]
    fn rejects_what_is_not_an_image() {
        let options = ImageOptions {
            format: None,
            quality: 80,
            max_side: None,
        };
        assert!(matches!(
            process(b"%PDF-1.7", &options),
            Err(JobError::Unsupported)
        ));
    }

    #[test]
    fn bmp_without_format_turns_into_png() {
        let mut bmp = Vec::new();
        RgbImage::new(4, 3)
            .write_to(&mut Cursor::new(&mut bmp), ImageFormat::Bmp)
            .unwrap();
        let options = ImageOptions {
            format: None,
            quality: 80,
            max_side: None,
        };
        let encoded = process(&bmp, &options).unwrap();
        assert_eq!(encoded.format, Format::Png);
        assert!(!encoded.same_shape);
        assert_eq!(dimensions(&encoded.bytes), (4, 3));
    }
}
