//! HEIC y AVIF los abre Windows con sus extensiones de imagen: no hay librería
//! que empaquetar ni licencia que revisar. Si la extensión falta, se avisa.

use image::DynamicImage;

use crate::images::Format;
use crate::jobs::JobError;

/// Qué trae un archivo de la familia HEIF, según su encabezado.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Container {
    Avif,
    Heic,
}

impl Container {
    /// El formato de origen, si Livi lo escribe.
    pub fn format(self) -> Option<Format> {
        match self {
            Container::Avif => Some(Format::Avif),
            Container::Heic => None,
        }
    }
}

const HEIC_BRANDS: [&[u8; 4]; 10] = [
    b"heic", b"heix", b"heim", b"heis", b"hevc", b"hevx", b"hevm", b"hevs", b"mif1", b"msf1",
];

/// Los dos empiezan con una caja `ftyp`: la marca principal, la versión y las
/// marcas compatibles, de a cuatro letras.
pub fn sniff(bytes: &[u8]) -> Option<Container> {
    if bytes.get(4..8)? != b"ftyp" {
        return None;
    }
    let size = u32::from_be_bytes(bytes.get(..4)?.try_into().ok()?) as usize;
    let end = size.clamp(12, 256).min(bytes.len());
    let brands: Vec<&[u8; 4]> = bytes[8..end]
        .as_chunks::<4>()
        .0
        .iter()
        .enumerate()
        .filter(|(position, _)| *position != 1)
        .map(|(_, brand)| brand)
        .collect();
    if brands
        .iter()
        .any(|brand| matches!(*brand, b"avif" | b"avis"))
    {
        Some(Container::Avif)
    } else if brands.iter().any(|brand| HEIC_BRANDS.contains(brand)) {
        Some(Container::Heic)
    } else {
        None
    }
}

/// La imagen derecha y en sRGB. `Codec` cuando a Windows le falta la extensión.
#[cfg(windows)]
pub fn decode(bytes: &[u8]) -> Result<DynamicImage, JobError> {
    use windows::Graphics::Imaging::{
        BitmapAlphaMode, BitmapDecoder, BitmapPixelFormat, BitmapTransform, ColorManagementMode,
        ExifOrientationMode,
    };
    use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};

    /// Lo que devuelve Windows cuando no tiene con qué decodificar el video de adentro.
    const CODEC_NOT_FOUND: u32 = 0xC00D_5212;

    // Los hilos de trabajo no traen COM iniciado; repetirlo no hace daño.
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };

    // El encabezado ya dijo qué es: si Windows no lo reconoce, le falta la extensión.
    let decoder = (|| {
        let stream = InMemoryRandomAccessStream::new()?;
        let writer = DataWriter::CreateDataWriter(&stream)?;
        writer.WriteBytes(bytes)?;
        writer.StoreAsync()?.join()?;
        writer.DetachStream()?;
        stream.Seek(0)?;
        BitmapDecoder::CreateAsync(&stream)?.join()
    })()
    .map_err(|_: windows::core::Error| JobError::Codec)?;

    let (width, height, pixels) = (|| {
        let pixels = decoder
            .GetPixelDataTransformedAsync(
                BitmapPixelFormat::Rgba8,
                BitmapAlphaMode::Straight,
                &BitmapTransform::new()?,
                ExifOrientationMode::RespectExifOrientation,
                ColorManagementMode::ColorManageToSRgb,
            )?
            .join()?
            .DetachPixelData()?;
        Ok((
            decoder.OrientedPixelWidth()?,
            decoder.OrientedPixelHeight()?,
            pixels.to_vec(),
        ))
    })()
    .map_err(|error: windows::core::Error| {
        if error.code().0 as u32 == CODEC_NOT_FOUND {
            JobError::Codec
        } else {
            JobError::Decode
        }
    })?;

    let rgba = image::RgbaImage::from_raw(width, height, pixels).ok_or(JobError::Decode)?;
    // Una foto no tiene transparencia: sin ese canal pesa menos al guardarla.
    if rgba.pixels().all(|pixel| pixel[3] == u8::MAX) {
        Ok(DynamicImage::ImageRgb8(
            DynamicImage::ImageRgba8(rgba).to_rgb8(),
        ))
    } else {
        Ok(DynamicImage::ImageRgba8(rgba))
    }
}

#[cfg(not(windows))]
pub fn decode(_bytes: &[u8]) -> Result<DynamicImage, JobError> {
    Err(JobError::Unsupported)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn header(brands: &[&[u8; 4]]) -> Vec<u8> {
        let size = 8 + 4 + brands.len() as u32 * 4;
        let mut bytes = size.to_be_bytes().to_vec();
        bytes.extend_from_slice(b"ftyp");
        bytes.extend_from_slice(brands[0]);
        bytes.extend_from_slice(&[0; 4]);
        for brand in &brands[1..] {
            bytes.extend_from_slice(*brand);
        }
        bytes
    }

    #[test]
    fn tells_a_phone_photo_from_an_avif_and_from_a_video() {
        assert_eq!(sniff(&header(&[b"heic", b"mif1"])), Some(Container::Heic));
        assert_eq!(sniff(&header(&[b"avif", b"mif1"])), Some(Container::Avif));
        // La marca principal genérica no alcanza: mandan las compatibles.
        assert_eq!(sniff(&header(&[b"mif1", b"avif"])), Some(Container::Avif));
        assert_eq!(sniff(&header(&[b"isom", b"mp42"])), None);
        assert_eq!(sniff(b"\xFF\xD8\xFF\xE0 una foto en JPG"), None);
        assert_eq!(sniff(b""), None);
    }
}
