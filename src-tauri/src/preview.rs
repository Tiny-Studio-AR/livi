//! Miniaturas de páginas con el lector de PDF que trae Windows: sin DLL extra.

use tauri::ipc::Response;

use crate::images::Format;
use crate::jobs::JobError;

/// Resolución de PDF a imágenes: nítida en pantalla y para imprimir en casa.
const EXPORT_DPI: f32 = 150.0;
/// Resolución para leer el texto de una página escaneada.
#[cfg(windows)]
const READ_DPI: f32 = 220.0;

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageSize {
    pub width: f32,
    pub height: f32,
}

#[cfg(windows)]
mod platform {
    use super::PageSize;
    use windows::Data::Pdf::{PdfDocument, PdfPageRenderOptions};
    use windows::Storage::StorageFile;
    use windows::Storage::Streams::{DataReader, InMemoryRandomAccessStream};
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
    use windows::core::HSTRING;

    fn open(path: &str) -> windows::core::Result<PdfDocument> {
        // Los hilos de trabajo no traen COM iniciado; repetirlo no hace daño.
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path))?.join()?;
        PdfDocument::LoadFromFileAsync(&file)?.join()
    }

    /// Tamaño de cada página ya girada, para reservar el lugar de la miniatura.
    pub fn pages(path: &str) -> windows::core::Result<Vec<PageSize>> {
        let document = open(path)?;
        (0..document.PageCount()?)
            .map(|index| {
                let size = document.GetPage(index)?.Size()?;
                Ok(PageSize {
                    width: size.Width,
                    height: size.Height,
                })
            })
            .collect()
    }

    /// PNG de la página `index` con `width` píxeles de ancho.
    pub fn thumbnail(path: &str, index: u32, width: u32) -> windows::core::Result<Vec<u8>> {
        let document = open(path)?;
        render(&document, index, width)
    }

    /// Varias miniaturas con el PDF abierto una sola vez. La que falla queda vacía.
    pub fn thumbnails(
        path: &str,
        indexes: &[u32],
        width: u32,
    ) -> windows::core::Result<Vec<Vec<u8>>> {
        let document = open(path)?;
        Ok(indexes
            .iter()
            .map(|index| render(&document, *index, width).unwrap_or_default())
            .collect())
    }

    /// Un PDF abierto para sacarle las páginas en PNG, de a una.
    pub struct Pages(PdfDocument);

    impl Pages {
        pub fn open(path: &str) -> windows::core::Result<Self> {
            open(path).map(Self)
        }

        pub fn count(&self) -> windows::core::Result<u32> {
            self.0.PageCount()
        }

        /// La página `index` a `dpi` puntos por pulgada.
        pub fn page(&self, index: u32, dpi: f32) -> windows::core::Result<Vec<u8>> {
            // El tamaño viene en píxeles de 96 por pulgada.
            let width = self.0.GetPage(index)?.Size()?.Width;
            let pixels = (width / 96.0 * dpi).round().clamp(16.0, 10_000.0) as u32;
            render(&self.0, index, pixels)
        }
    }

    /// La página dibujada para leerle el texto: nítida, sin pasar el tope del lector.
    /// También devuelve sus medidas, en píxeles de 96 por pulgada.
    pub fn for_reading(
        path: &str,
        index: u32,
        largest: u32,
    ) -> windows::core::Result<(Vec<u8>, f32, f32)> {
        let document = open(path)?;
        let size = document.GetPage(index)?.Size()?;
        let scale = (largest as f32 / size.Width.max(size.Height)).min(super::READ_DPI / 96.0);
        let width = (size.Width * scale).round().max(16.0) as u32;
        Ok((render(&document, index, width)?, size.Width, size.Height))
    }

    fn render(document: &PdfDocument, index: u32, width: u32) -> windows::core::Result<Vec<u8>> {
        let page = document.GetPage(index)?;
        let options = PdfPageRenderOptions::new()?;
        options.SetDestinationWidth(width)?;
        let stream = InMemoryRandomAccessStream::new()?;
        page.RenderWithOptionsToStreamAsync(&stream, &options)?
            .join()?;
        let size = stream.Size()? as u32;
        let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
        reader.LoadAsync(size)?.join()?;
        let mut bytes = vec![0; size as usize];
        reader.ReadBytes(&mut bytes)?;
        Ok(bytes)
    }
}

/// PDF a imágenes. Cada página se entrega apenas está lista, para no tenerlas todas
/// en memoria. Llama a Windows: correr fuera del hilo de la ventana.
/// Cuántas páginas tiene el PDF, para el lector de Windows.
pub(crate) fn page_count(path: &str) -> Result<u32, JobError> {
    #[cfg(windows)]
    return platform::Pages::open(path)
        .and_then(|pages| pages.count())
        .map_err(|_| JobError::Decode);
    #[cfg(not(windows))]
    {
        let _ = path;
        Err(JobError::Unsupported)
    }
}

/// Una página como PNG para leerle el texto, con su ancho y alto en píxeles de 96 por
/// pulgada.
#[cfg(windows)]
pub(crate) fn for_reading(
    path: &str,
    index: u32,
    largest: u32,
) -> Result<(Vec<u8>, f32, f32), JobError> {
    platform::for_reading(path, index, largest).map_err(|_| JobError::Decode)
}

pub fn render_each(
    path: &str,
    format: Format,
    mut page: impl FnMut(usize, usize, Vec<u8>) -> Result<(), JobError>,
) -> Result<(), JobError> {
    #[cfg(windows)]
    {
        let pages = platform::Pages::open(path).map_err(|_| JobError::Decode)?;
        let total = pages.count().map_err(|_| JobError::Decode)?;
        for index in 0..total {
            let png = pages
                .page(index, EXPORT_DPI)
                .map_err(|_| JobError::Decode)?;
            let bytes = if format == Format::Png {
                png
            } else {
                let image = image::load_from_memory(&png).map_err(|_| JobError::Decode)?;
                crate::images::to_jpeg(&image, 88)?
            };
            page(index as usize, total as usize, bytes)?;
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (path, format, EXPORT_DPI, &mut page);
        Err(JobError::Unsupported)
    }
}

#[tauri::command]
pub async fn pdf_pages(path: String) -> Result<Vec<PageSize>, String> {
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(move || platform::pages(&path))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.message());
    #[cfg(not(windows))]
    Err(format!("sin vista previa: {path}"))
}

/// Tope de miniaturas por pedido y de ancho de una página dibujada.
const BATCH_LIMIT: usize = 64;
const MAX_WIDTH: u32 = 4000;

/// Varias imágenes en una sola respuesta: por cada una, el número de página y el
/// largo (los dos de 4 bytes, el menos significativo primero) y después el PNG.
fn frame(indexes: &[u32], images: &[Vec<u8>]) -> Vec<u8> {
    let mut out = Vec::with_capacity(images.iter().map(|image| image.len() + 8).sum());
    for (index, image) in indexes.iter().zip(images) {
        out.extend_from_slice(&index.to_le_bytes());
        out.extend_from_slice(&(image.len() as u32).to_le_bytes());
        out.extend_from_slice(image);
    }
    out
}

/// Miniaturas de varias páginas en un solo viaje, con el PDF abierto una sola vez.
#[tauri::command]
pub async fn pdf_thumbnails(
    path: String,
    indexes: Vec<u32>,
    width: u32,
) -> Result<Response, String> {
    let indexes: Vec<u32> = indexes.into_iter().take(BATCH_LIMIT).collect();
    let width = width.clamp(16, MAX_WIDTH);
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(move || {
        platform::thumbnails(&path, &indexes, width).map(|images| frame(&indexes, &images))
    })
    .await
    .map_err(|error| error.to_string())?
    .map(Response::new)
    .map_err(|error| error.message());
    #[cfg(not(windows))]
    Err(format!("sin vista previa: {path} {indexes:?} {width}"))
}

#[tauri::command]
pub async fn pdf_thumbnail(path: String, index: u32, width: u32) -> Result<Response, String> {
    let width = width.clamp(16, MAX_WIDTH);
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(move || platform::thumbnail(&path, index, width))
        .await
        .map_err(|error| error.to_string())?
        .map(Response::new)
        .map_err(|error| error.message());
    #[cfg(not(windows))]
    Err(format!("sin vista previa: {path} {index} {width}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frames_each_page_with_its_number_and_length() {
        let out = frame(&[4, 9], &[vec![1, 2, 3], Vec::new()]);
        assert_eq!(
            out,
            [4, 0, 0, 0, 3, 0, 0, 0, 1, 2, 3, 9, 0, 0, 0, 0, 0, 0, 0]
        );
    }
}
