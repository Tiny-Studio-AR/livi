//! Miniaturas de páginas con el lector de PDF que trae Windows: sin DLL extra.

use tauri::ipc::Response;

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
