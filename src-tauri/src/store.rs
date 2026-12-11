//! La versión de Microsoft Store corre empaquetada (MSIX) y se actualiza desde la Store;
//! la de GitHub usa su propio actualizador.

#[cfg(windows)]
pub fn is_packaged() -> bool {
    windows::ApplicationModel::Package::Current().is_ok()
}

#[cfg(not(windows))]
pub fn is_packaged() -> bool {
    false
}

#[tauri::command]
pub async fn distribution() -> &'static str {
    if is_packaged() { "store" } else { "github" }
}
