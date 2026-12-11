//! Archivos copiados en el Explorador, para pegarlos en la lista con Ctrl+V.

#[cfg(windows)]
fn copied() -> Vec<String> {
    use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};

    /// Lista de archivos, el formato que deja Copiar en el Explorador.
    const CF_HDROP: u32 = 15;
    const COUNT: u32 = u32::MAX;

    let mut paths = Vec::new();
    unsafe {
        if OpenClipboard(None).is_err() {
            return paths;
        }
        if let Ok(handle) = GetClipboardData(CF_HDROP) {
            let files = HDROP(handle.0);
            for index in 0..DragQueryFileW(files, COUNT, None) {
                let length = DragQueryFileW(files, index, None) as usize;
                let mut name = vec![0u16; length + 1];
                DragQueryFileW(files, index, Some(&mut name));
                paths.push(String::from_utf16_lossy(&name[..length]));
            }
        }
        let _ = CloseClipboard();
    }
    paths
}

#[cfg(not(windows))]
fn copied() -> Vec<String> {
    Vec::new()
}

/// Solo rutas: lo que hay adentro de los archivos se lee recién al agregarlos.
#[tauri::command]
pub fn clipboard_files() -> Vec<String> {
    copied()
}
