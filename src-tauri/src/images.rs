//! Procesamiento de imágenes: decodifica, endereza según EXIF, achica y codifica.
//! Funciones puras sobre bytes; el disco y los hilos los maneja `jobs`.

use std::io::Cursor;

use image::imageops::FilterType;
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageFormat, ImageReader, Rgb, RgbImage};
use serde::Deserialize;

use crate::jobs::JobError;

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

pub fn decode(input: &[u8]) -> Result<Decoded, JobError> {
    let reader = ImageReader::new(Cursor::new(input))
        .with_guessed_format()
        .map_err(|_| JobError::Read)?;
    let detected = reader.format().ok_or(JobError::Unsupported)?;
    let source = Format::from_image_format(detected);
    let mut decoder = reader.into_decoder().map_err(|_| JobError::Unsupported)?;
    let orientation = decoder.orientation().map_err(|_| JobError::Decode)?;
    let mut image = DynamicImage::from_decoder(decoder).map_err(|_| JobError::Decode)?;
    image.apply_orientation(orientation);
    Ok(Decoded {
        image,
        source,
        upright: orientation == image::metadata::Orientation::NoTransforms,
    })
}

/// JPG sin transparencia (lo transparente queda blanco).
pub fn to_jpeg(image: &DynamicImage, quality: u8) -> Result<Vec<u8>, JobError> {
    encode(image, Format::Jpg, quality)
}

pub fn process(input: &[u8], options: &ImageOptions) -> Result<Encoded, JobError> {
    let reader = ImageReader::new(Cursor::new(input))
        .with_guessed_format()
        .map_err(|_| JobError::Read)?;
    let detected = reader.format().ok_or(JobError::Unsupported)?;
    // BMP, GIF y TIFF se abren pero no se escriben: si no se elige formato, salen en PNG.
    let source = Format::from_image_format(detected);
    let mut decoder = reader.into_decoder().map_err(|_| JobError::Unsupported)?;
    let orientation = decoder.orientation().map_err(|_| JobError::Decode)?;
    let mut image = DynamicImage::from_decoder(decoder).map_err(|_| JobError::Decode)?;
    image.apply_orientation(orientation);

    let resized = match options.max_side {
        Some(max) if image.width().max(image.height()) > max => {
            image = image.resize(max, max, FilterType::Lanczos3);
            true
        }
        _ => false,
    };

    let format = options.format.or(source).unwrap_or(Format::Png);
    let bytes = encode(&image, format, options.quality.clamp(1, 100))?;
    Ok(Encoded {
        bytes,
        format,
        same_shape: source == Some(format) && !resized,
    })
}

fn encode(image: &DynamicImage, format: Format, quality: u8) -> Result<Vec<u8>, JobError> {
    let mut out = Vec::new();
    match format {
        Format::Jpg => {
            let rgb = flatten(image);
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality)
                .encode_image(&rgb)
                .map_err(|_| JobError::Encode)?;
        }
        Format::Png => {
            image
                .write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
                .map_err(|_| JobError::Encode)?;
            out = oxipng::optimize_from_memory(&out, &oxipng::Options::from_preset(2))
                .map_err(|_| JobError::Encode)?;
        }
        Format::Webp => {
            let rgba = image.to_rgba8();
            let encoded = webp::Encoder::from_rgba(&rgba, rgba.width(), rgba.height())
                .encode_simple(false, quality as f32)
                .map_err(|_| JobError::Encode)?;
            out = encoded.to_vec();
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
