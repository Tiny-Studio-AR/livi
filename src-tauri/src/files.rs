use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum FileKind {
    Image,
    Pdf,
    Text,
    /// Filas y columnas en texto: CSV y TSV.
    Table,
}

pub fn kind_of(path: &Path) -> Option<FileKind> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    match extension.as_str() {
        "jpg" | "jpeg" | "jfif" | "jpe" | "png" | "webp" | "avif" | "heic" | "heif" | "bmp"
        | "gif" | "tif" | "tiff" => Some(FileKind::Image),
        "pdf" => Some(FileKind::Pdf),
        "txt" | "md" => Some(FileKind::Text),
        "csv" | "tsv" => Some(FileKind::Table),
        _ => None,
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub path: String,
    pub name: String,
    pub kind: FileKind,
    pub bytes: u64,
}

#[derive(Debug, Default, Serialize)]
pub struct Inspection {
    pub files: Vec<FileInfo>,
    /// Nombres de lo que no se agregó: formatos que Livi no abre, carpetas sin nada útil.
    pub skipped: Vec<String>,
}

/// Tope de archivos que se toman de una carpeta, y de carpetas adentro de carpetas.
const FOLDER_LIMIT: usize = 2000;
const FOLDER_DEPTH: u8 = 8;

fn info_of(path: &Path) -> Option<FileInfo> {
    let kind = kind_of(path)?;
    let metadata = std::fs::metadata(path).ok().filter(|m| m.is_file())?;
    Some(FileInfo {
        path: path.to_string_lossy().into_owned(),
        name: path.file_name()?.to_string_lossy().into_owned(),
        kind,
        bytes: metadata.len(),
    })
}

/// Los archivos que Livi abre adentro de una carpeta, por nombre. No sigue accesos directos.
fn walk(folder: &Path, depth: u8, found: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(folder) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|entry| entry.file_name().to_string_lossy().to_lowercase());
    for entry in entries {
        if found.len() >= FOLDER_LIMIT {
            return;
        }
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        let path = entry.path();
        if kind.is_dir() {
            if depth < FOLDER_DEPTH {
                walk(&path, depth + 1, found);
            }
        } else if kind.is_file() && kind_of(&path).is_some() {
            found.push(path);
        }
    }
}

fn name_of(path: &Path) -> String {
    path.file_name()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned()
}

/// Una carpeta aporta lo que tiene adentro; lo que no se puede abrir se anota aparte.
pub fn inspect(paths: &[String]) -> Inspection {
    let mut inspection = Inspection::default();
    let mut seen = HashSet::new();
    for raw in paths {
        let path = Path::new(raw);
        if path.is_dir() {
            let mut found = Vec::new();
            walk(path, 0, &mut found);
            if found.is_empty() {
                inspection.skipped.push(name_of(path));
            }
            for info in found.iter().filter_map(|path| info_of(path)) {
                if seen.insert(info.path.clone()) {
                    inspection.files.push(info);
                }
            }
            continue;
        }
        match info_of(path) {
            Some(info) => {
                if seen.insert(info.path.clone()) {
                    inspection.files.push(info);
                }
            }
            None => inspection.skipped.push(name_of(path)),
        }
    }
    inspection
}

#[tauri::command]
pub async fn inspect_files(paths: Vec<String>) -> Inspection {
    inspect(&paths)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kind_ignores_case_and_rejects_the_rest() {
        assert_eq!(kind_of(Path::new("a/Foto.JPG")), Some(FileKind::Image));
        assert_eq!(kind_of(Path::new("descarga.jfif")), Some(FileKind::Image));
        assert_eq!(kind_of(Path::new("IMG_0042.HEIC")), Some(FileKind::Image));
        assert_eq!(kind_of(Path::new("informe.pdf")), Some(FileKind::Pdf));
        assert_eq!(kind_of(Path::new("notas.txt")), Some(FileKind::Text));
        assert_eq!(kind_of(Path::new("ventas.CSV")), Some(FileKind::Table));
        assert_eq!(kind_of(Path::new("planilla.xlsx")), None);
        assert_eq!(kind_of(Path::new("sin_extension")), None);
    }

    #[test]
    fn inspect_reads_size_and_counts_what_it_cannot_open() {
        let dir = std::env::temp_dir().join(format!("livi-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let pdf = dir.join("uno.pdf");
        std::fs::write(&pdf, b"12345").unwrap();
        let other = dir.join("dos.xlsx");
        std::fs::write(&other, b"1").unwrap();
        let missing = dir.join("no-existe.png");

        let result = inspect(&[
            pdf.to_string_lossy().into_owned(),
            other.to_string_lossy().into_owned(),
            missing.to_string_lossy().into_owned(),
            dir.to_string_lossy().into_owned(),
        ]);

        // La carpeta trae el mismo PDF: no se repite.
        assert_eq!(result.files.len(), 1);
        assert_eq!(result.files[0].name, "uno.pdf");
        assert_eq!(result.files[0].bytes, 5);
        assert_eq!(result.skipped, ["dos.xlsx", "no-existe.png"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_folder_gives_what_it_holds_in_name_order() {
        let dir = std::env::temp_dir().join(format!("livi-folder-{}", std::process::id()));
        let inner = dir.join("escaneos");
        let empty = dir.join("vacia");
        std::fs::create_dir_all(&inner).unwrap();
        std::fs::create_dir_all(&empty).unwrap();
        std::fs::write(dir.join("b.png"), b"1").unwrap();
        std::fs::write(dir.join("A.jpg"), b"1").unwrap();
        std::fs::write(dir.join("notas.docx"), b"1").unwrap();
        std::fs::write(inner.join("hoja.pdf"), b"1").unwrap();

        let result = inspect(&[dir.to_string_lossy().into_owned()]);
        let names: Vec<&str> = result.files.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(names, ["A.jpg", "b.png", "hoja.pdf"]);
        assert!(result.skipped.is_empty());

        let nothing = inspect(&[empty.to_string_lossy().into_owned()]);
        assert!(nothing.files.is_empty());
        assert_eq!(nothing.skipped.len(), 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
