use std::path::Path;

use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum FileKind {
    Image,
    Pdf,
    Text,
}

pub fn kind_of(path: &Path) -> Option<FileKind> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    match extension.as_str() {
        "jpg" | "jpeg" | "jfif" | "jpe" | "png" | "webp" | "bmp" | "gif" | "tif" | "tiff" => {
            Some(FileKind::Image)
        }
        "pdf" => Some(FileKind::Pdf),
        "txt" | "md" => Some(FileKind::Text),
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
    pub skipped: usize,
}

pub fn inspect(paths: &[String]) -> Inspection {
    let mut inspection = Inspection::default();
    for raw in paths {
        let path = Path::new(raw);
        let info = kind_of(path).and_then(|kind| {
            let metadata = std::fs::metadata(path).ok().filter(|m| m.is_file())?;
            Some(FileInfo {
                path: raw.clone(),
                name: path.file_name()?.to_string_lossy().into_owned(),
                kind,
                bytes: metadata.len(),
            })
        });
        match info {
            Some(info) => inspection.files.push(info),
            None => inspection.skipped += 1,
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
        assert_eq!(kind_of(Path::new("informe.pdf")), Some(FileKind::Pdf));
        assert_eq!(kind_of(Path::new("notas.txt")), Some(FileKind::Text));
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

        assert_eq!(result.files.len(), 1);
        assert_eq!(result.files[0].name, "uno.pdf");
        assert_eq!(result.files[0].bytes, 5);
        assert_eq!(result.skipped, 3);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
