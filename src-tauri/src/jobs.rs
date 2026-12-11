//! Corre una tarea sobre muchos archivos en paralelo y avisa a la ventana cómo va
//! cada uno. El resultado se guarda al lado del original, sin pisarlo nunca.

use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::images::{self, ImageOptions};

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
                bytes_after: Some(saved.bytes),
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
    bytes: u64,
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
        bytes: out.bytes.len() as u64,
    }))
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
            let result = image_one(path, &options);
            let _ = app.emit(PROGRESS_EVENT, Progress::from_result(job_id, path, result));
        });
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
