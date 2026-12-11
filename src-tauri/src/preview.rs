//! Miniaturas de páginas con el lector de PDF que trae Windows: sin DLL extra.

use tauri::ipc::Response;

use crate::images::Format;
use crate::jobs::JobError;

/// Resolución de PDF a imágenes: nítida en pantalla y para imprimir en casa.
const EXPORT_DPI: f32 = 150.0;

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

    /// Cada página en PNG, a `dpi` puntos por pulgada.
    pub fn all_pages(path: &str, dpi: f32) -> windows::core::Result<Vec<Vec<u8>>> {
        let document = open(path)?;
        (0..document.PageCount()?)
            .map(|index| {
                // El tamaño viene en píxeles de 96 por pulgada.
                let width = document.GetPage(index)?.Size()?.Width;
                let pixels = (width / 96.0 * dpi).round().clamp(16.0, 10_000.0) as u32;
                render(&document, index, pixels)
            })
            .collect()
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

/// PDF a imágenes, una por página. Llama a Windows: correr fuera del hilo de la ventana.
pub fn render_pages(path: &str, format: Format) -> Result<Vec<Vec<u8>>, JobError> {
    #[cfg(windows)]
    {
        let pages = platform::all_pages(path, EXPORT_DPI).map_err(|_| JobError::Decode)?;
        if format == Format::Png {
            return Ok(pages);
        }
        pages
            .iter()
            .map(|png| {
                let image = image::load_from_memory(png).map_err(|_| JobError::Decode)?;
                crate::images::to_jpeg(&image, 88)
            })
            .collect()
    }
    #[cfg(not(windows))]
    {
        let _ = (path, format, EXPORT_DPI);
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

#[tauri::command]
pub async fn pdf_thumbnail(path: String, index: u32, width: u32) -> Result<Response, String> {
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(move || platform::thumbnail(&path, index, width))
        .await
        .map_err(|error| error.to_string())?
        .map(Response::new)
        .map_err(|error| error.message());
    #[cfg(not(windows))]
    Err(format!("sin vista previa: {path} {index} {width}"))
}
