//! Corre una tarea sobre muchos archivos en paralelo y avisa a la ventana cómo va
//! cada uno. El resultado se guarda al lado del original, sin pisarlo nunca.

use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::convert::{self, PdfLevel};
use crate::images::{self, Format, ImageOptions};
use crate::markdown;
use crate::pdf::{self, PageEdit, Turn};

pub const PROGRESS_EVENT: &str = "job-progress";
const SUFFIX: &str = "livi";

/// Códigos que la ventana traduce a un mensaje.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum JobError {
    Read,
    Unsupported,
    Decode,
    Encode,
    Write,
    /// PDF con contraseña.
    Locked,
    /// PDF sin texto que leer, por ejemplo escaneado.
    NoText,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Working,
    Done,
    /// El resultado pesaba lo mismo o más que el original: no se guardó.
    Unchanged,
    Error,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub job_id: u32,
    pub path: String,
    pub status: Status,
    pub output_path: Option<String>,
    pub bytes_after: Option<u64>,
    pub error: Option<JobError>,
}

impl Progress {
    fn new(job_id: u32, path: &str, status: Status) -> Self {
        Self {
            job_id,
            path: path.to_owned(),
            status,
            output_path: None,
            bytes_after: None,
            error: None,
        }
    }

    fn from_result(job_id: u32, path: &str, result: Result<Option<Saved>, JobError>) -> Self {
        match result {
            Ok(Some(saved)) => Self {
                output_path: Some(saved.path.to_string_lossy().into_owned()),
                bytes_after: saved.bytes,
                ..Self::new(job_id, path, Status::Done)
            },
            Ok(None) => Self::new(job_id, path, Status::Unchanged),
            Err(error) => Self {
                error: Some(error),
                ..Self::new(job_id, path, Status::Error)
            },
        }
    }
}

struct Saved {
    path: PathBuf,
    /// Peso del resultado; `None` cuando es una carpeta o lo comparten varios archivos.
    bytes: Option<u64>,
}

/// `foto.png` → `foto-livi.webp`, `foto-livi-2.webp`... el primero que no exista.
pub fn candidate(input: &Path, extension: &str, attempt: u32) -> PathBuf {
    let stem = input.file_stem().unwrap_or_default().to_string_lossy();
    let name = match attempt {
        1 => format!("{stem}-{SUFFIX}.{extension}"),
        n => format!("{stem}-{SUFFIX}-{n}.{extension}"),
    };
    input.with_file_name(name)
}

/// Crea el archivo de salida sin pisar nada, aunque dos hilos elijan el mismo nombre.
fn save_beside(input: &Path, extension: &str, bytes: &[u8]) -> Result<PathBuf, JobError> {
    for attempt in 1..1000 {
        let target = candidate(input, extension, attempt);
        match OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&target)
        {
            Ok(mut file) => {
                if file.write_all(bytes).is_err() {
                    drop(file);
                    let _ = fs::remove_file(&target);
                    return Err(JobError::Write);
                }
                return Ok(target);
            }
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(_) => return Err(JobError::Write),
        }
    }
    Err(JobError::Write)
}

/// Corre una tarea sobre un archivo sin que un error inesperado en una librería
/// cierre la app: ese archivo queda marcado como dañado y el resto sigue.
fn guarded<T>(work: impl FnOnce() -> Result<T, JobError>) -> Result<T, JobError> {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(work)).unwrap_or(Err(JobError::Decode))
}

fn for_each_parallel(items: &[String], work: impl Fn(&str) + Sync) {
    let next = AtomicUsize::new(0);
    let workers = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .min(items.len())
        .max(1);
    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| {
                while let Some(item) = items.get(next.fetch_add(1, Ordering::Relaxed)) {
                    work(item);
                }
            });
        }
    });
}

fn image_one(path: &str, options: &ImageOptions) -> Result<Option<Saved>, JobError> {
    let input = fs::read(path).map_err(|_| JobError::Read)?;
    let out = images::process(&input, options)?;
    if out.same_shape && out.bytes.len() >= input.len() {
        return Ok(None);
    }
    let target = save_beside(Path::new(path), out.format.extension(), &out.bytes)?;
    Ok(Some(Saved {
        path: target,
        bytes: Some(out.bytes.len() as u64),
    }))
}

/// Crea `informe-livi/`, `informe-livi-2/`... la primera carpeta que no exista.
fn folder_beside(input: &Path) -> Result<PathBuf, JobError> {
    let stem = input.file_stem().unwrap_or_default().to_string_lossy();
    for attempt in 1..1000 {
        let name = match attempt {
            1 => format!("{stem}-{SUFFIX}"),
            n => format!("{stem}-{SUFFIX}-{n}"),
        };
        let target = input.with_file_name(name);
        match fs::create_dir(&target) {
            Ok(()) => return Ok(target),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(_) => return Err(JobError::Write),
        }
    }
    Err(JobError::Write)
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum PdfOperation {
    Rotate {
        turn: Turn,
    },
    Split,
    Compress {
        level: PdfLevel,
    },
    /// Cada página como imagen, en una carpeta nueva.
    Images {
        format: Format,
    },
}

/// Guarda varios archivos numerados en una carpeta nueva al lado del original.
fn save_numbered(input: &Path, parts: &[Vec<u8>], extension: &str) -> Result<Saved, JobError> {
    let folder = folder_beside(input)?;
    let stem = input.file_stem().unwrap_or_default().to_string_lossy();
    let digits = parts.len().to_string().len();
    for (index, part) in parts.iter().enumerate() {
        let name = format!("{stem}-{:0digits$}.{extension}", index + 1);
        fs::write(folder.join(name), part).map_err(|_| JobError::Write)?;
    }
    Ok(Saved {
        path: folder,
        bytes: None,
    })
}

fn pdf_one(path: &str, operation: PdfOperation) -> Result<Option<Saved>, JobError> {
    let input_path = Path::new(path);
    let input = fs::read(path).map_err(|_| JobError::Read)?;
    match operation {
        PdfOperation::Rotate { turn } => {
            let out = pdf::rotate(&input, turn)?;
            let target = save_beside(input_path, "pdf", &out)?;
            // Girar no cambia el peso de verdad: no se muestra la diferencia.
            Ok(Some(Saved {
                path: target,
                bytes: None,
            }))
        }
        PdfOperation::Split => {
            let stem = input_path.file_stem().unwrap_or_default().to_string_lossy();
            let mut folder: Option<PathBuf> = None;
            let total = pdf::split_each(&input, |index, total, part| {
                let target = match &folder {
                    Some(folder) => folder.clone(),
                    None => folder.insert(folder_beside(input_path)?).clone(),
                };
                let digits = total.to_string().len();
                let name = format!("{stem}-{:0digits$}.pdf", index + 1);
                fs::write(target.join(name), part).map_err(|_| JobError::Write)
            })?;
            // Una sola página no se separa.
            if total < 2 {
                return Ok(None);
            }
            Ok(folder.map(|path| Saved { path, bytes: None }))
        }
        PdfOperation::Compress { level } => {
            let out = convert::compress_pdf(&input, level)?;
            // Si no baja, no se guarda nada: el original ya estaba liviano.
            if out.len() >= input.len() {
                return Ok(None);
            }
            let target = save_beside(input_path, "pdf", &out)?;
            Ok(Some(Saved {
                path: target,
                bytes: Some(out.len() as u64),
            }))
        }
        PdfOperation::Images { format } => {
            let pages = crate::preview::render_pages(path, format)?;
            save_numbered(input_path, &pages, format.extension()).map(Some)
        }
    }
}

/// Junta varios archivos en uno: unir PDF, imágenes a PDF.
type Combine = fn(&[Vec<u8>]) -> Result<Vec<u8>, JobError>;

/// Junta varios archivos en un PDF al lado del primero.
fn combine_all(paths: &[String], combine: Combine) -> Result<PathBuf, JobError> {
    let inputs = paths
        .iter()
        .map(|path| fs::read(path).map_err(|_| JobError::Read))
        .collect::<Result<Vec<_>, _>>()?;
    let out = combine(&inputs)?;
    let first = Path::new(paths.first().ok_or(JobError::Read)?);
    save_beside(first, "pdf", &out)
}

#[tauri::command]
pub async fn process_images(
    app: AppHandle,
    job_id: u32,
    paths: Vec<String>,
    options: ImageOptions,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        for_each_parallel(&paths, |path| {
            let _ = app.emit(PROGRESS_EVENT, Progress::new(job_id, path, Status::Working));
            let result = guarded(|| image_one(path, &options));
            let _ = app.emit(PROGRESS_EVENT, Progress::from_result(job_id, path, result));
        });
    })
    .await
    .map_err(|error| error.to_string())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditedPdf {
    pub path: String,
    pub bytes: u64,
}

/// Guarda al lado del original un PDF con las páginas reordenadas, giradas o quitadas.
#[tauri::command]
pub async fn edit_pdf(
    path: String,
    pages: Vec<PageEdit>,
    total: usize,
) -> Result<EditedPdf, JobError> {
    tauri::async_runtime::spawn_blocking(move || {
        let input = fs::read(&path).map_err(|_| JobError::Read)?;
        let out = guarded(|| pdf::edit(&input, &pages, total))?;
        let target = save_beside(Path::new(&path), "pdf", &out)?;
        Ok(EditedPdf {
            path: target.to_string_lossy().into_owned(),
            bytes: out.len() as u64,
        })
    })
    .await
    .map_err(|_| JobError::Write)?
}

/// PDF o texto a Markdown, al lado del original. Un `.md` ya está en Markdown.
fn markdown_one(path: &str) -> Result<Option<Saved>, JobError> {
    let input_path = Path::new(path);
    let extension = input_path
        .extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if extension == "md" {
        return Ok(None);
    }
    let input = fs::read(path).map_err(|_| JobError::Read)?;
    let out = if extension == "pdf" {
        markdown::pdf_to_markdown(&input)?
    } else {
        markdown::text_to_markdown(&markdown::decode_text(&input))
    };
    let target = save_beside(input_path, "md", out.as_bytes())?;
    Ok(Some(Saved {
        path: target,
        bytes: None,
    }))
}

#[tauri::command]
pub async fn to_markdown(app: AppHandle, job_id: u32, paths: Vec<String>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        for_each_parallel(&paths, |path| {
            let _ = app.emit(PROGRESS_EVENT, Progress::new(job_id, path, Status::Working));
            let result = guarded(|| markdown_one(path));
            let _ = app.emit(PROGRESS_EVENT, Progress::from_result(job_id, path, result));
        });
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn process_pdfs(
    app: AppHandle,
    job_id: u32,
    paths: Vec<String>,
    operation: PdfOperation,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        for_each_parallel(&paths, |path| {
            let _ = app.emit(PROGRESS_EVENT, Progress::new(job_id, path, Status::Working));
            let result = guarded(|| pdf_one(path, operation));
            let _ = app.emit(PROGRESS_EVENT, Progress::from_result(job_id, path, result));
        });
    })
    .await
    .map_err(|error| error.to_string())
}

/// Une los PDF en uno, al lado del primero.
#[tauri::command]
pub async fn merge_pdfs(app: AppHandle, job_id: u32, paths: Vec<String>) -> Result<(), String> {
    combine_job(app, job_id, paths, pdf::merge).await
}

/// Junta las imágenes en un PDF, una por página, al lado de la primera.
#[tauri::command]
pub async fn images_to_pdf(app: AppHandle, job_id: u32, paths: Vec<String>) -> Result<(), String> {
    combine_job(app, job_id, paths, convert::images_to_pdf).await
}

/// Cada archivo recibe el mismo resultado: el PDF que salió de juntarlos.
async fn combine_job(
    app: AppHandle,
    job_id: u32,
    paths: Vec<String>,
    combine: Combine,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        for path in &paths {
            let _ = app.emit(PROGRESS_EVENT, Progress::new(job_id, path, Status::Working));
        }
        let result = guarded(|| combine_all(&paths, combine));
        for path in &paths {
            let each = result.clone().map(|target| {
                Some(Saved {
                    path: target,
                    bytes: None,
                })
            });
            let _ = app.emit(PROGRESS_EVENT, Progress::from_result(job_id, path, each));
        }
    })
    .await
    .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_go_beside_the_original() {
        let input = Path::new("C:/fotos/viaje.png");
        assert_eq!(
            candidate(input, "webp", 1),
            Path::new("C:/fotos/viaje-livi.webp")
        );
        assert_eq!(
            candidate(input, "webp", 3),
            Path::new("C:/fotos/viaje-livi-3.webp")
        );
    }

    #[test]
    fn never_overwrites_and_runs_every_item() {
        let dir = std::env::temp_dir().join(format!("livi-jobs-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let input = dir.join("a.png");
        fs::write(dir.join("a-livi.jpg"), b"previo").unwrap();

        let items: Vec<String> = (0..6)
            .map(|_| input.to_string_lossy().into_owned())
            .collect();
        for_each_parallel(&items, |_| {
            save_beside(&input, "jpg", b"nuevo").unwrap();
        });

        assert_eq!(fs::read(dir.join("a-livi.jpg")).unwrap(), b"previo");
        for n in 2..=7 {
            assert_eq!(
                fs::read(dir.join(format!("a-livi-{n}.jpg"))).unwrap(),
                b"nuevo"
            );
        }
        fs::remove_dir_all(&dir).unwrap();
    }
}
