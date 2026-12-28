//! Corre una tarea sobre muchos archivos en paralelo y avisa a la ventana cómo va
//! cada uno. El resultado se guarda al lado del original o en la carpeta elegida,
//! sin pisar nunca un archivo que ya existe.

use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, AtomicUsize, Ordering};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::convert::{self, PdfLevel};
use crate::images::{self, Format, ImageOptions};
use crate::markdown;
use crate::pdf::{self, PageEdit, Turn};
use crate::pdf_text::{self, PageText, TextEdit};
use crate::table::Table;
use crate::table_out::{self, Target};

pub const PROGRESS_EVENT: &str = "job-progress";
/// El nombre que llevan los archivos nuevos cuando la ventana no manda uno.
const SUFFIX: &str = "livi";

/// Lo que se agrega al nombre del original: letras y números, nada que rompa una ruta.
fn suffix_of(raw: &str) -> String {
    let clean: String = raw
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .take(24)
        .collect();
    if clean.is_empty() {
        SUFFIX.to_owned()
    } else {
        clean
    }
}

/// Códigos que la ventana traduce a un mensaje.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum JobError {
    Read,
    Unsupported,
    Decode,
    Encode,
    Write,
    /// La carpeta elegida para guardar no está y no se pudo crear (un disco desconectado).
    Folder,
    /// A Windows le falta la extensión para abrir esa imagen (HEIC, AVIF).
    Codec,
    /// PDF con contraseña.
    Locked,
    /// PDF sin texto que leer, por ejemplo escaneado.
    NoText,
    /// PDF sin marca de agua que se pueda quitar.
    NoMark,
    /// El archivo no tiene nada adentro.
    Empty,
    /// No entra en el formato pedido: más filas, columnas o letras de las que admite.
    Limit,
    /// Letras que un PDF hecho por Livi no puede escribir (emojis, chino, árabe).
    Letters,
    /// Se canceló a mitad de un archivo. No llega a la ventana: ese archivo vuelve a quedar sin resultado.
    #[serde(skip)]
    Cancelled,
}

/// La última tarea cancelada. Los archivos que todavía no empezaron no se procesan.
#[derive(Default)]
pub struct Cancelled(AtomicU32);

impl Cancelled {
    fn is(&self, job_id: u32) -> bool {
        self.0.load(Ordering::Relaxed) == job_id
    }
}

#[tauri::command]
pub fn cancel_job(state: State<'_, Cancelled>, job_id: u32) {
    state.0.store(job_id, Ordering::Relaxed);
}

/// Dice si hay que dejar de trabajar.
pub(crate) type Stop<'a> = &'a (dyn Fn() -> bool + Sync);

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

pub(crate) struct Saved {
    pub path: PathBuf,
    /// Peso del resultado; `None` cuando es una carpeta o lo comparten varios archivos.
    pub bytes: Option<u64>,
}

/// `foto.png` → `foto-comprimido.webp`, `foto-comprimido-2.webp`... el primero que no
/// exista. El sufijo dice qué se le hizo al archivo.
pub fn candidate(input: &Path, suffix: &str, extension: &str, attempt: u32) -> PathBuf {
    let stem = input.file_stem().unwrap_or_default().to_string_lossy();
    // Lo que ya pasó por lo mismo no repite el sufijo: "foto-editado" sigue como
    // "foto-editado-2", no "foto-editado-editado".
    let ending = format!("-{suffix}");
    let (stem, attempt) = match stem.strip_suffix(&ending) {
        Some(base) if !base.is_empty() => (base.to_owned(), attempt + 1),
        _ => (stem.into_owned(), attempt),
    };
    let name = match attempt {
        1 => format!("{stem}-{suffix}.{extension}"),
        n => format!("{stem}-{suffix}-{n}.{extension}"),
    };
    input.with_file_name(name)
}

/// Dónde va lo nuevo: al lado del original o, si se eligió una carpeta para todo,
/// ahí adentro. Devuelve la ruta que haría de original en ese lugar.
fn place(input: &Path, dest: Option<&Path>) -> PathBuf {
    match (dest, input.file_name()) {
        (Some(folder), Some(name)) => folder.join(name),
        _ => input.to_path_buf(),
    }
}

/// La carpeta elegida en los ajustes; vacía vale por ninguna.
fn dest_of(raw: &Option<String>) -> Option<&Path> {
    raw.as_deref()
        .filter(|folder| !folder.trim().is_empty())
        .map(Path::new)
}

/// La carpeta elegida, lista para recibir archivos. Si la borraron se vuelve a crear;
/// si no se puede, la tarea no empieza: mejor avisar antes que después de trabajar.
pub(crate) fn ready_dest(raw: &Option<String>) -> Result<Option<&Path>, JobError> {
    let Some(folder) = dest_of(raw) else {
        return Ok(None);
    };
    fs::create_dir_all(folder).map_err(|_| JobError::Folder)?;
    Ok(Some(folder))
}

/// Ningún archivo llegó a empezar: todos reciben el mismo error.
fn fail_all(app: &AppHandle, job_id: u32, paths: &[String], error: JobError) {
    for path in paths {
        let failed = Progress::from_result(job_id, path, Err(error));
        let _ = app.emit(PROGRESS_EVENT, failed);
    }
}

/// Un nombre escrito por la persona, sin lo que Windows no acepta en un archivo.
fn stem_of(raw: &str) -> Option<String> {
    let clean: String = raw
        .chars()
        .filter(|letter| !letter.is_control() && !r#"\/:*?"<>|"#.contains(*letter))
        .collect();
    let clean = clean.trim().trim_end_matches('.').trim_end();
    let clean = match clean.len().checked_sub(4) {
        Some(cut) if clean.is_char_boundary(cut) && clean[cut..].eq_ignore_ascii_case(".pdf") => {
            clean[..cut].trim_end()
        }
        _ => clean,
    };
    let clean: String = clean.chars().take(120).collect();
    (!clean.is_empty()).then_some(clean)
}

fn save_beside(
    input: &Path,
    suffix: &str,
    extension: &str,
    bytes: &[u8],
) -> Result<PathBuf, JobError> {
    save_new(
        |attempt| candidate(input, suffix, extension, attempt),
        bytes,
    )
}

/// Crea el archivo de salida sin pisar nada, aunque dos hilos elijan el mismo nombre.
/// `target_of` da el nombre para cada intento.
fn save_new(target_of: impl Fn(u32) -> PathBuf, bytes: &[u8]) -> Result<PathBuf, JobError> {
    for attempt in 1..1000 {
        let target = target_of(attempt);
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
pub(crate) fn guarded<T>(work: impl FnOnce() -> Result<T, JobError>) -> Result<T, JobError> {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(work)).unwrap_or(Err(JobError::Decode))
}

pub(crate) fn for_each_parallel(items: &[String], stop: Stop, work: impl Fn(&str) + Sync) {
    let next = AtomicUsize::new(0);
    let workers = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .min(items.len())
        .max(1);
    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| {
                while !stop()
                    && let Some(item) = items.get(next.fetch_add(1, Ordering::Relaxed))
                {
                    work(item);
                }
            });
        }
    });
}

/// Con `lighter` (comprimir) nunca se guarda algo que pese igual o más que el original.
pub(crate) fn image_one(
    path: &str,
    options: &ImageOptions,
    lighter: bool,
    suffix: &str,
    dest: Option<&Path>,
) -> Result<Option<Saved>, JobError> {
    let input = fs::read(path).map_err(|_| JobError::Read)?;
    let mut out = images::process(&input, options)?;
    if lighter && out.bytes.len() >= input.len() && options.format.is_some() {
        // El formato pedido la hacía más pesada (una captura a JPG): va en el suyo.
        let own = ImageOptions {
            format: None,
            ..*options
        };
        out = images::process(&input, &own)?;
    }
    if (lighter || out.same_shape) && out.bytes.len() >= input.len() {
        return Ok(None);
    }
    let beside = place(Path::new(path), dest);
    let target = save_beside(&beside, suffix, out.format.extension(), &out.bytes)?;
    Ok(Some(Saved {
        path: target,
        bytes: Some(out.bytes.len() as u64),
    }))
}

/// Crea `informe-livi/`, `informe-livi-2/`... la primera carpeta que no exista.
fn folder_beside(input: &Path, suffix: &str) -> Result<PathBuf, JobError> {
    let stem = input.file_stem().unwrap_or_default().to_string_lossy();
    for attempt in 1..1000 {
        let name = match attempt {
            1 => format!("{stem}-{suffix}"),
            n => format!("{stem}-{suffix}-{n}"),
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
    /// Sin las marcas de agua que el PDF guarda como tales.
    Unmark,
}

/// Escribe archivos numerados en una carpeta nueva al lado del original, de a uno:
/// `informe-livi/informe-01.pdf`... Si se cancela o falla, la carpeta se va.
struct Numbered<'a> {
    input: &'a Path,
    suffix: &'a str,
    extension: &'a str,
    stop: Stop<'a>,
    folder: Option<PathBuf>,
}

impl<'a> Numbered<'a> {
    fn new(input: &'a Path, suffix: &'a str, extension: &'a str, stop: Stop<'a>) -> Self {
        Self {
            input,
            suffix,
            extension,
            stop,
            folder: None,
        }
    }

    fn write(&mut self, index: usize, total: usize, bytes: &[u8]) -> Result<(), JobError> {
        if (self.stop)() {
            return Err(JobError::Cancelled);
        }
        let folder = match &self.folder {
            Some(folder) => folder,
            None => self.folder.insert(folder_beside(self.input, self.suffix)?),
        };
        let stem = self.input.file_stem().unwrap_or_default().to_string_lossy();
        let digits = total.to_string().len();
        let name = format!("{stem}-{:0digits$}.{}", index + 1, self.extension);
        fs::write(folder.join(name), bytes).map_err(|_| JobError::Write)
    }

    /// La carpeta con todo adentro, o nada si el trabajo no terminó bien.
    fn finish<T>(self, result: Result<T, JobError>) -> Result<Option<PathBuf>, JobError> {
        match result {
            Ok(_) => Ok(self.folder),
            Err(error) => {
                // La carpeta la creó esta tarea recién: adentro solo hay páginas a medias.
                if let Some(folder) = &self.folder {
                    let _ = fs::remove_dir_all(folder);
                }
                Err(error)
            }
        }
    }
}

pub(crate) fn pdf_one(
    path: &str,
    operation: PdfOperation,
    suffix: &str,
    dest: Option<&Path>,
    stop: Stop,
) -> Result<Option<Saved>, JobError> {
    let beside = &place(Path::new(path), dest);
    let input = fs::read(path).map_err(|_| JobError::Read)?;
    match operation {
        PdfOperation::Rotate { turn } => {
            let out = pdf::rotate(&input, turn)?;
            let target = save_beside(beside, suffix, "pdf", &out)?;
            // Girar no cambia el peso de verdad: no se muestra la diferencia.
            Ok(Some(Saved {
                path: target,
                bytes: None,
            }))
        }
        PdfOperation::Split => {
            // Una sola página no se separa: no llega a escribirse nada.
            let mut parts = Numbered::new(beside, suffix, "pdf", stop);
            let split = pdf::split_each(&input, |index, total, part| {
                parts.write(index, total, &part)
            });
            let folder = parts.finish(split)?;
            Ok(folder.map(|path| Saved { path, bytes: None }))
        }
        PdfOperation::Compress { level } => {
            let out = convert::compress_pdf(&input, level)?;
            // Si no baja, no se guarda nada: el original ya estaba liviano.
            if out.len() >= input.len() {
                return Ok(None);
            }
            let target = save_beside(beside, suffix, "pdf", &out)?;
            Ok(Some(Saved {
                path: target,
                bytes: Some(out.len() as u64),
            }))
        }
        PdfOperation::Unmark => {
            let out = crate::watermark::remove(&input)?;
            let target = save_beside(beside, suffix, "pdf", &out)?;
            // Quitar la marca no es para que pese menos: no se muestra la diferencia.
            Ok(Some(Saved {
                path: target,
                bytes: None,
            }))
        }
        PdfOperation::Images { format } => {
            let mut pages = Numbered::new(beside, suffix, format.extension(), stop);
            let rendered = crate::preview::render_each(path, format, |index, total, page| {
                pages.write(index, total, &page)
            });
            let folder = pages.finish(rendered)?;
            Ok(folder.map(|path| Saved { path, bytes: None }))
        }
    }
}

/// Junta varios archivos en uno: unir PDF, imágenes a PDF.
pub(crate) type Combine = fn(&[Vec<u8>]) -> Result<Vec<u8>, JobError>;

/// Junta varios archivos en un PDF, al lado del primero o en `dest`. Con `name` lleva ese
/// nombre; si no, el del primero con el sufijo.
pub(crate) fn combine_all(
    paths: &[String],
    combine: Combine,
    suffix: &str,
    name: Option<&str>,
    dest: Option<&Path>,
    stop: Stop,
) -> Result<PathBuf, JobError> {
    let inputs = paths
        .iter()
        .map(|path| fs::read(path).map_err(|_| JobError::Read))
        .collect::<Result<Vec<_>, _>>()?;
    let out = combine(&inputs)?;
    if stop() {
        return Err(JobError::Cancelled);
    }
    let first = &place(Path::new(paths.first().ok_or(JobError::Read)?), dest);
    match name.and_then(stem_of) {
        Some(stem) => save_new(
            |attempt| {
                first.with_file_name(match attempt {
                    1 => format!("{stem}.pdf"),
                    n => format!("{stem}-{n}.pdf"),
                })
            },
            &out,
        ),
        None => save_beside(first, suffix, "pdf", &out),
    }
}

/// Una imagen en su propio PDF de una página.
pub(crate) fn image_to_pdf(
    path: &str,
    suffix: &str,
    dest: Option<&Path>,
    stop: Stop,
) -> Result<Option<Saved>, JobError> {
    let one = [path.to_owned()];
    let target = combine_all(&one, convert::images_to_pdf, suffix, None, dest, stop)?;
    Ok(Some(Saved {
        path: target,
        bytes: None,
    }))
}

/// Corre `work` sobre cada archivo y le avisa a la ventana cómo le fue.
fn run_each(
    app: &AppHandle,
    job_id: u32,
    paths: &[String],
    work: impl Fn(&str, Stop) -> Result<Option<Saved>, JobError> + Sync,
) {
    let cancelled = app.state::<Cancelled>();
    let stop = || cancelled.is(job_id);
    for_each_parallel(paths, &stop, |path| {
        let _ = app.emit(PROGRESS_EVENT, Progress::new(job_id, path, Status::Working));
        let result = guarded(|| work(path, &stop));
        if result
            .as_ref()
            .is_err_and(|error| *error == JobError::Cancelled)
        {
            return;
        }
        let _ = app.emit(PROGRESS_EVENT, Progress::from_result(job_id, path, result));
    });
}

#[tauri::command]
pub async fn process_images(
    app: AppHandle,
    job_id: u32,
    paths: Vec<String>,
    options: ImageOptions,
    lighter: bool,
    suffix: String,
    dest: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let suffix = suffix_of(&suffix);
        let dest = match ready_dest(&dest) {
            Ok(dest) => dest,
            Err(error) => return fail_all(&app, job_id, &paths, error),
        };
        run_each(&app, job_id, &paths, |path, _| {
            image_one(path, &options, lighter, &suffix, dest)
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

/// Un PDF nuevo con las páginas elegidas, en ese orden y con su giro. `total` es
/// cuántas páginas vio quien las eligió; sin él vale la cuenta del propio PDF.
pub(crate) fn pages_one(
    path: &str,
    pages: &[PageEdit],
    total: Option<usize>,
    suffix: &str,
    dest: Option<&Path>,
) -> Result<Saved, JobError> {
    let input = fs::read(path).map_err(|_| JobError::Read)?;
    let total = match total {
        Some(total) => total,
        None => pdf::page_count(&input)?,
    };
    let out = pdf::edit(&input, pages, total)?;
    let target = save_beside(&place(Path::new(path), dest), suffix, "pdf", &out)?;
    Ok(Saved {
        path: target,
        bytes: Some(out.len() as u64),
    })
}

/// Guarda un PDF nuevo con las páginas reordenadas, giradas o quitadas.
#[tauri::command]
pub async fn edit_pdf(
    path: String,
    pages: Vec<PageEdit>,
    total: usize,
    suffix: String,
    dest: Option<String>,
) -> Result<EditedPdf, JobError> {
    tauri::async_runtime::spawn_blocking(move || {
        let dest = ready_dest(&dest)?;
        let suffix = suffix_of(&suffix);
        let saved = guarded(|| pages_one(&path, &pages, Some(total), &suffix, dest))?;
        Ok(EditedPdf {
            path: saved.path.to_string_lossy().into_owned(),
            bytes: saved.bytes.unwrap_or_default(),
        })
    })
    .await
    .map_err(|_| JobError::Write)?
}

/// El texto de una página del PDF, en tramos, para cambiarlo.
#[tauri::command]
pub async fn pdf_text(path: String, index: usize) -> Result<PageText, JobError> {
    tauri::async_runtime::spawn_blocking(move || {
        guarded(|| {
            let input = fs::read(&path).map_err(|_| JobError::Read)?;
            let mut page = pdf_text::page_text(&input, index)?;
            crate::ocr::read_scrambled(&windows_path(&path), index as u32, &mut page);
            Ok(page)
        })
    })
    .await
    .map_err(|_| JobError::Read)?
}

/// El texto de varias páginas para leer el PDF: el archivo se lee una sola vez.
#[tauri::command]
pub async fn pdf_texts(
    path: String,
    indexes: Vec<usize>,
) -> Result<Vec<Option<PageText>>, JobError> {
    tauri::async_runtime::spawn_blocking(move || {
        guarded(|| {
            let input = fs::read(&path).map_err(|_| JobError::Read)?;
            let mut pages = pdf_text::page_texts(&input, &indexes)?;
            for (page, index) in pages.iter_mut().zip(&indexes) {
                if let Some(page) = page {
                    crate::ocr::read_scrambled(&windows_path(&path), *index as u32, page);
                }
            }
            Ok(pages)
        })
    })
    .await
    .map_err(|_| JobError::Read)?
}

/// El texto de una página escaneada, leído con el lector de Windows.
#[tauri::command]
pub async fn pdf_ocr(path: String, index: u32) -> Result<PageText, JobError> {
    tauri::async_runtime::spawn_blocking(move || {
        guarded(|| crate::ocr::page_text(&windows_path(&path), index))
    })
    .await
    .map_err(|_| JobError::Read)?
}

/// Windows.Data.Pdf no abre una ruta con `/`.
fn windows_path(path: &str) -> String {
    path.replace('/', "\\")
}

/// Un PDF nuevo con los textos cambiados y agregados.
pub(crate) fn text_one(
    path: &str,
    edits: &[TextEdit],
    total: usize,
    suffix: &str,
    dest: Option<&Path>,
) -> Result<Saved, JobError> {
    let input = fs::read(path).map_err(|_| JobError::Read)?;
    let out = pdf_text::write_text(&input, edits, total)?;
    let target = save_beside(&place(Path::new(path), dest), suffix, "pdf", &out)?;
    Ok(Saved {
        path: target,
        bytes: Some(out.len() as u64),
    })
}

#[tauri::command]
pub async fn write_pdf_text(
    path: String,
    edits: Vec<TextEdit>,
    total: usize,
    suffix: String,
    dest: Option<String>,
) -> Result<EditedPdf, JobError> {
    tauri::async_runtime::spawn_blocking(move || {
        let dest = ready_dest(&dest)?;
        let suffix = suffix_of(&suffix);
        let saved = guarded(|| text_one(&path, &edits, total, &suffix, dest))?;
        Ok(EditedPdf {
            path: saved.path.to_string_lossy().into_owned(),
            bytes: saved.bytes.unwrap_or_default(),
        })
    })
    .await
    .map_err(|_| JobError::Write)?
}

/// Un CSV o TSV a Excel, PDF o Markdown.
pub(crate) fn table_one(
    path: &str,
    target: Target,
    suffix: &str,
    dest: Option<&Path>,
    stop: Stop,
) -> Result<Option<Saved>, JobError> {
    let input = fs::read(path).map_err(|_| JobError::Read)?;
    let table = Table::parse(&input)?;
    let name = Path::new(path).file_stem().unwrap_or_default();
    let out = table_out::write(&table, target, &name.to_string_lossy(), stop)?;
    let beside = place(Path::new(path), dest);
    Ok(Some(Saved {
        path: save_beside(&beside, suffix, target.extension(), &out)?,
        bytes: None,
    }))
}

#[tauri::command]
pub async fn convert_tables(
    app: AppHandle,
    job_id: u32,
    paths: Vec<String>,
    target: Target,
    suffix: String,
    dest: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let suffix = suffix_of(&suffix);
        let dest = match ready_dest(&dest) {
            Ok(dest) => dest,
            Err(error) => return fail_all(&app, job_id, &paths, error),
        };
        run_each(&app, job_id, &paths, |path, stop| {
            table_one(path, target, &suffix, dest, stop)
        });
    })
    .await
    .map_err(|error| error.to_string())
}

/// PDF o texto a Markdown. Un `.md` ya está en Markdown.
pub(crate) fn markdown_one(
    path: &str,
    suffix: &str,
    dest: Option<&Path>,
) -> Result<Option<Saved>, JobError> {
    let extension = Path::new(path)
        .extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if extension == "md" {
        return Ok(None);
    }
    let input = fs::read(path).map_err(|_| JobError::Read)?;
    let out = if extension == "pdf" {
        // Un PDF que es solo imagen se lee con el lector de Windows.
        // Y uno con letras disfrazadas también: lo que dice el archivo no es lo que se ve.
        match markdown::pdf_to_markdown(&input) {
            Err(JobError::NoText) => crate::ocr::markdown(&windows_path(path))?,
            Ok(text) if pdf_text::has_scrambled(&input) => {
                crate::ocr::markdown(&windows_path(path)).unwrap_or(text)
            }
            other => other?,
        }
    } else {
        markdown::text_to_markdown(&markdown::decode_text(&input))
    };
    let target = save_beside(&place(Path::new(path), dest), suffix, "md", out.as_bytes())?;
    Ok(Some(Saved {
        path: target,
        bytes: None,
    }))
}

#[tauri::command]
pub async fn to_markdown(
    app: AppHandle,
    job_id: u32,
    paths: Vec<String>,
    suffix: String,
    dest: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let suffix = suffix_of(&suffix);
        let dest = match ready_dest(&dest) {
            Ok(dest) => dest,
            Err(error) => return fail_all(&app, job_id, &paths, error),
        };
        run_each(&app, job_id, &paths, |path, _| {
            markdown_one(path, &suffix, dest)
        });
    })
    .await
    .map_err(|error| error.to_string())
}

/// Cada imagen pasa a un PDF con su mismo nombre.
#[tauri::command]
pub async fn images_to_pdfs(
    app: AppHandle,
    job_id: u32,
    paths: Vec<String>,
    suffix: String,
    dest: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let suffix = suffix_of(&suffix);
        let dest = match ready_dest(&dest) {
            Ok(dest) => dest,
            Err(error) => return fail_all(&app, job_id, &paths, error),
        };
        run_each(&app, job_id, &paths, |path, stop| {
            image_to_pdf(path, &suffix, dest, stop)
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
    suffix: String,
    dest: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let suffix = suffix_of(&suffix);
        let dest = match ready_dest(&dest) {
            Ok(dest) => dest,
            Err(error) => return fail_all(&app, job_id, &paths, error),
        };
        run_each(&app, job_id, &paths, |path, stop| {
            pdf_one(path, operation, &suffix, dest, stop)
        });
    })
    .await
    .map_err(|error| error.to_string())
}

/// Junta PDF e imágenes en un solo PDF.
#[tauri::command]
pub async fn join_files(
    app: AppHandle,
    job_id: u32,
    paths: Vec<String>,
    suffix: String,
    name: Option<String>,
    dest: Option<String>,
) -> Result<(), String> {
    let suffix = suffix_of(&suffix);
    combine_job(app, job_id, paths, convert::join, suffix, name, dest).await
}

/// Cada archivo recibe el mismo resultado: el PDF que salió de juntarlos.
async fn combine_job(
    app: AppHandle,
    job_id: u32,
    paths: Vec<String>,
    combine: Combine,
    suffix: String,
    name: Option<String>,
    dest: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dest = match ready_dest(&dest) {
            Ok(dest) => dest,
            Err(error) => return fail_all(&app, job_id, &paths, error),
        };
        for path in &paths {
            let _ = app.emit(PROGRESS_EVENT, Progress::new(job_id, path, Status::Working));
        }
        let cancelled = app.state::<Cancelled>();
        let result = guarded(|| {
            combine_all(&paths, combine, &suffix, name.as_deref(), dest, &|| {
                cancelled.is(job_id)
            })
        });
        if result
            .as_ref()
            .is_err_and(|error| *error == JobError::Cancelled)
        {
            return;
        }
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
            candidate(input, "comprimido", "webp", 1),
            Path::new("C:/fotos/viaje-comprimido.webp")
        );
        assert_eq!(
            candidate(input, "comprimido", "webp", 3),
            Path::new("C:/fotos/viaje-comprimido-3.webp")
        );
        // Lo editado otra vez sigue la cuenta en lugar de repetir el sufijo.
        let edited = Path::new("C:/docs/constancia-editado.pdf");
        assert_eq!(
            candidate(edited, "editado", "pdf", 1),
            Path::new("C:/docs/constancia-editado-2.pdf")
        );
    }

    #[test]
    fn a_joined_pdf_takes_the_typed_name_without_overwriting() {
        let folder = std::env::temp_dir().join(format!("livi-nombre-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let first = folder.join("escaneo.pdf");
        fs::write(&first, b"uno").unwrap();
        let paths = [first.to_string_lossy().into_owned()];
        let combine: Combine = |inputs| Ok(inputs.concat());
        let join = |name| combine_all(&paths, combine, "unido", name, None, &|| false).unwrap();

        assert_eq!(join(Some("Contrato")), folder.join("Contrato.pdf"));
        assert_eq!(join(Some("Contrato")), folder.join("Contrato-2.pdf"));
        assert_eq!(join(Some(" / ")), folder.join("escaneo-unido.pdf"));
        assert_eq!(join(None), folder.join("escaneo-unido-2.pdf"));
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_chosen_folder_takes_the_new_files_and_the_original_stays() {
        let root = std::env::temp_dir().join(format!("livi-destino-{}", std::process::id()));
        let (from, to) = (root.join("origen"), root.join("salida"));
        fs::create_dir_all(&from).unwrap();
        fs::create_dir_all(&to).unwrap();
        let note = from.join("notas.txt");
        fs::write(&note, "Lista\n- uno\n- dos\n").unwrap();

        let saved = markdown_one(&note.to_string_lossy(), "convertido", Some(&to))
            .unwrap()
            .unwrap();
        assert_eq!(saved.path, to.join("notas-convertido.md"));
        assert_eq!(fs::read_dir(&from).unwrap().count(), 1);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn same_names_from_two_folders_do_not_step_on_each_other() {
        let root = std::env::temp_dir().join(format!("livi-mismo-nombre-{}", std::process::id()));
        let (first, second, to) = (root.join("a"), root.join("b"), root.join("salida"));
        for folder in [&first, &second, &to] {
            fs::create_dir_all(folder).unwrap();
        }
        for folder in [&first, &second] {
            fs::write(folder.join("notas.txt"), "Lista\n- uno\n").unwrap();
        }
        let save = |folder: &Path| {
            let note = folder.join("notas.txt");
            markdown_one(&note.to_string_lossy(), "convertido", Some(&to))
                .unwrap()
                .unwrap()
                .path
        };
        assert_eq!(save(&first), to.join("notas-convertido.md"));
        assert_eq!(save(&second), to.join("notas-convertido-2.md"));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn the_folder_of_the_original_as_destination_keeps_the_original() {
        let root = std::env::temp_dir().join(format!("livi-misma-carpeta-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let photo = root.join("foto.png");
        image::RgbImage::from_fn(64, 64, |x, y| image::Rgb([x as u8 * 3, y as u8 * 3, 90]))
            .save(&photo)
            .unwrap();
        let before = fs::read(&photo).unwrap();
        let options = ImageOptions {
            format: Some(Format::Png),
            quality: 80,
            max_side: Some(32),
        };

        let saved = image_one(
            &photo.to_string_lossy(),
            &options,
            false,
            "tamano",
            Some(&root),
        )
        .unwrap()
        .unwrap();
        assert_eq!(saved.path, root.join("foto-tamano.png"));
        assert_eq!(fs::read(&photo).unwrap(), before);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn each_image_gets_its_own_pdf_and_stays_where_it_was() {
        let root = std::env::temp_dir().join(format!("livi-foto-pdf-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let photo = root.join("comprobante.png");
        image::RgbImage::from_pixel(40, 30, image::Rgb([200, 120, 40]))
            .save(&photo)
            .unwrap();

        let saved = image_to_pdf(&photo.to_string_lossy(), "convertido", None, &|| false)
            .unwrap()
            .unwrap();
        assert_eq!(saved.path, root.join("comprobante-convertido.pdf"));
        let pdf = lopdf::Document::load(&saved.path).unwrap();
        assert_eq!(pdf.get_pages().len(), 1);
        assert!(photo.exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_chosen_folder_that_was_deleted_comes_back() {
        let root = std::env::temp_dir().join(format!("livi-carpeta-{}", std::process::id()));
        let gone = Some(root.join("ya no está").to_string_lossy().into_owned());
        assert_eq!(
            ready_dest(&gone).unwrap(),
            Some(root.join("ya no está").as_path())
        );
        assert!(root.join("ya no está").is_dir());
        assert_eq!(ready_dest(&None).unwrap(), None);
        assert_eq!(ready_dest(&Some("  ".into())).unwrap(), None);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_typed_name_loses_what_windows_rejects() {
        assert_eq!(
            stem_of("  Contrato: Pérez/2026.pdf "),
            Some("Contrato Pérez2026".into())
        );
        assert_eq!(stem_of("Informe final.PDF"), Some("Informe final".into()));
        assert_eq!(stem_of("año.."), Some("año".into()));
        assert_eq!(stem_of(" ?? "), None);
        assert_eq!(stem_of(""), None);
    }

    #[test]
    fn a_suffix_only_keeps_what_is_safe_in_a_name() {
        assert_eq!(suffix_of("comprimido"), "comprimido");
        assert_eq!(suffix_of("1920px"), "1920px");
        assert_eq!(suffix_of("../..\\x:y"), "xy");
        assert_eq!(suffix_of(""), "livi");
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
        for_each_parallel(&items, &|| false, |_| {
            save_beside(&input, "livi", "jpg", b"nuevo").unwrap();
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

    #[test]
    fn a_cancelled_job_leaves_the_rest_untouched() {
        let items: Vec<String> = (0..200).map(|n| n.to_string()).collect();
        let done = AtomicUsize::new(0);
        for_each_parallel(&items, &|| done.load(Ordering::Relaxed) >= 3, |_| {
            done.fetch_add(1, Ordering::Relaxed);
        });
        // Cada hilo termina lo que tenía entre manos y no toma nada más.
        assert!(done.load(Ordering::Relaxed) < 100);
    }

    #[test]
    fn a_cancelled_split_removes_its_folder() {
        let dir = std::env::temp_dir().join(format!("livi-cancel-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let input = dir.join("informe.pdf");
        fs::write(&input, crate::pdf::tests::sample(4)).unwrap();
        let path = input.to_string_lossy().into_owned();

        let written = AtomicUsize::new(0);
        let stop = || written.fetch_add(1, Ordering::Relaxed) >= 2;
        let result = pdf_one(&path, PdfOperation::Split, "separado", None, &stop);
        assert!(matches!(result, Err(JobError::Cancelled)));
        assert!(!dir.join("informe-separado").exists());

        let saved = pdf_one(&path, PdfOperation::Split, "separado", None, &|| false)
            .unwrap()
            .unwrap();
        assert_eq!(fs::read_dir(saved.path).unwrap().count(), 4);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn compressing_never_saves_something_heavier() {
        let dir = std::env::temp_dir().join(format!("livi-lighter-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        // Una captura: colores planos. En PNG pesa poco; en JPG, más.
        let capture = image::RgbImage::from_fn(400, 300, |x, y| {
            let dark = (x / 50 + y / 50) % 2 == 0;
            image::Rgb(if dark { [20, 20, 30] } else { [255, 255, 255] })
        });
        let input = dir.join("captura.png");
        capture.save(&input).unwrap();
        let weight = fs::metadata(&input).unwrap().len();
        let path = input.to_string_lossy().into_owned();
        let options = ImageOptions {
            format: Some(crate::images::Format::Jpg),
            quality: 75,
            max_side: Some(1600),
        };

        if let Some(saved) = image_one(&path, &options, true, "comprimido", None).unwrap() {
            assert!(saved.bytes.unwrap() < weight);
            assert_eq!(saved.path.extension().unwrap(), "png");
        }
        // Convertir es otra cosa: el formato pedido se respeta aunque pese más.
        let converted = image_one(&path, &options, false, "convertido", None)
            .unwrap()
            .unwrap();
        assert_eq!(converted.path.extension().unwrap(), "jpg");
        assert!(converted.bytes.unwrap() > weight);
        fs::remove_dir_all(&dir).unwrap();
    }
}
