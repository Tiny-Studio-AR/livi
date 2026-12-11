//! Archivos que llegan al abrir la app: desde el menú del Explorador, "Abrir con"
//! o arrastrados sobre el ícono. Si Livi ya estaba abierta, la segunda instancia
//! se los pasa a la primera.

use std::path::Path;
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, State};

/// Lo que llegó al abrir: los archivos y si vinieron de "Comprimir con Livi".
#[derive(Default, Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Launch {
    pub files: Vec<String>,
    pub compress: bool,
}

/// Orden del menú del Explorador (ver `livi-shell`).
const COMPRESS_FLAG: &str = "--compress";

impl Launch {
    pub fn from_args(args: &[String], cwd: &Path) -> Self {
        Self {
            files: files_from_args(args, cwd),
            compress: args.iter().any(|arg| arg == COMPRESS_FLAG),
        }
    }
}

#[derive(Default)]
pub struct LaunchFiles(Mutex<Launch>);

impl LaunchFiles {
    pub fn new(launch: Launch) -> Self {
        Self(Mutex::new(launch))
    }
}

/// Se queda con los argumentos que son archivos existentes; el primero es el ejecutable.
pub fn files_from_args(args: &[String], cwd: &Path) -> Vec<String> {
    args.iter()
        .skip(1)
        .filter(|arg| !arg.starts_with("--"))
        .map(|arg| {
            let path = Path::new(arg);
            if path.is_absolute() {
                path.to_path_buf()
            } else {
                cwd.join(path)
            }
        })
        .filter(|path| path.is_file())
        .map(|path| path.to_string_lossy().into_owned())
        .collect()
}

/// Los archivos quedan en cola hasta que la ventana los pide: si la página todavía
/// no cargó, el aviso se pierde pero los archivos no.
pub fn forward(app: &AppHandle, args: &[String], cwd: &str) {
    let launch = Launch::from_args(args, Path::new(cwd));
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    if !launch.files.is_empty() {
        let state = app.state::<LaunchFiles>();
        let mut queued = state
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        queued.files.extend(launch.files);
        queued.compress |= launch.compress;
        drop(queued);
        let _ = app.emit("open-files", ());
    }
}

#[tauri::command]
pub fn launch_files(state: State<'_, LaunchFiles>) -> Launch {
    std::mem::take(
        &mut *state
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_existing_files_and_drops_the_rest() {
        let dir = std::env::temp_dir().join(format!("livi-args-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a b.pdf"), b"1").unwrap();
        std::fs::write(dir.join("c.png"), b"1").unwrap();

        let args: Vec<String> = [
            "C:\\Livi\\livi.exe",
            "--hidden",
            "a b.pdf",
            dir.join("c.png").to_str().unwrap(),
            dir.join("no-existe.jpg").to_str().unwrap(),
            dir.to_str().unwrap(),
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();

        let files = files_from_args(&args, &dir);
        assert_eq!(files.len(), 2);
        assert!(!Launch::from_args(&args, &dir).compress);
        let mut compress = args.clone();
        compress.insert(1, "--compress".to_owned());
        assert!(Launch::from_args(&compress, &dir).compress);
        assert!(files[0].ends_with("a b.pdf"));
        assert!(files[1].ends_with("c.png"));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
