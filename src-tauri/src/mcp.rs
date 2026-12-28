//! Livi para asistentes: las mismas operaciones que la ventana, por MCP (JSON-RPC, una
//! línea por mensaje, por la entrada y la salida estándar). No abre ninguna conexión:
//! el asistente manda rutas y recibe rutas y pesos, nunca el contenido de un archivo.
//! Las reglas son las de siempre: lo nuevo lleva otro nombre y el original no se toca.

use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Deserialize;
use serde_json::{Value, json};

use crate::convert::{self, PdfLevel};
use crate::files::{self, FileKind};
use crate::images::{Format, ImageOptions};
use crate::jobs::{self, JobError, PdfOperation, Saved};
use crate::pdf::{self, PageEdit};
use crate::pdf_text::{self, Family, TextEdit};
use crate::table_out::Target;

/// Las versiones del protocolo que se hablan, de la más nueva a la más vieja.
const VERSIONS: [&str; 3] = ["2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS: &str = "Livi works on PDF, image, text and CSV files on this computer. \
Pass absolute paths. Every tool writes new files and never changes the originals: \
new files go next to each original, or into `dest` when given, with what was done in \
their name. Tools return paths and sizes, not file contents.";

const METHOD_NOT_FOUND: i32 = -32601;
const INVALID_PARAMS: i32 = -32602;
const PARSE_ERROR: i32 = -32700;

/// Lo que se agrega al nombre de cada archivo nuevo. Son los mismos que usa la ventana
/// (`name.*` en `src/lib/i18n.ts`): un archivo hecho por un asistente se llama igual.
struct Names {
    shrink: &'static str,
    join: &'static str,
    convert: &'static str,
    images: &'static str,
    split: &'static str,
    pages: &'static str,
    write: &'static str,
}

const SPANISH: Names = Names {
    shrink: "comprimido",
    join: "unido",
    convert: "convertido",
    images: "imagenes",
    split: "separado",
    pages: "paginas",
    write: "editado",
};

const ENGLISH: Names = Names {
    shrink: "compressed",
    join: "joined",
    convert: "converted",
    images: "images",
    split: "split",
    pages: "pages",
    write: "edited",
};

/// Como la ventana en "Automático": español si Windows está en español.
fn system_names() -> &'static Names {
    #[cfg(windows)]
    {
        const SPANISH_ID: u16 = 0x0a;
        // SAFETY: no recibe punteros ni tiene condiciones previas.
        let language = unsafe { windows::Win32::Globalization::GetUserDefaultUILanguage() };
        if language & 0x3ff == SPANISH_ID {
            return &SPANISH;
        }
    }
    &ENGLISH
}

/// Atiende a un asistente hasta que cierra la entrada.
pub fn serve(input: impl BufRead, mut output: impl Write) {
    let names = system_names();
    for line in input.lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(message) => answer(&message, names),
            Err(_) => Some(failure(Value::Null, PARSE_ERROR, "Parse error")),
        };
        let Some(reply) = reply else { continue };
        if writeln!(output, "{reply}").is_err() || output.flush().is_err() {
            break;
        }
    }
}

fn failure(id: Value, code: i32, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

/// La respuesta a un mensaje. Los avisos (sin `id`) no llevan respuesta.
fn answer(message: &Value, names: &Names) -> Option<Value> {
    let id = message.get("id")?.clone();
    let method = message.get("method")?.as_str()?;
    let params = message.get("params").cloned().unwrap_or(Value::Null);
    let result = match method {
        "initialize" => Ok(initialize(&params)),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => call(&params, names),
        _ => Err((METHOD_NOT_FOUND, "Method not found".to_owned())),
    };
    Some(match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err((code, message)) => failure(id, code, &message),
    })
}

fn initialize(params: &Value) -> Value {
    let asked = params.get("protocolVersion").and_then(Value::as_str);
    let version = VERSIONS
        .iter()
        .find(|version| Some(**version) == asked)
        .unwrap_or(&VERSIONS[0]);
    json!({
        "protocolVersion": version,
        "capabilities": { "tools": {} },
        "serverInfo": { "name": "livi", "title": "Livi", "version": env!("CARGO_PKG_VERSION") },
        "instructions": INSTRUCTIONS,
    })
}

fn tools() -> Value {
    let paths = json!({
        "type": "array",
        "items": { "type": "string" },
        "minItems": 1,
        "description": "Absolute paths of the files."
    });
    let dest = json!({
        "type": "string",
        "description": "Absolute path of a folder for the new files. Default: next to each original."
    });
    // Escriben archivos nuevos, pero no rompen nada ni salen de esta compu.
    let writes = json!({ "readOnlyHint": false, "destructiveHint": false, "openWorldHint": false });
    json!([
        {
            "name": "list_files",
            "title": "List files",
            "description": "Says which of the given files Livi can open, their kind (image, pdf, text or table), their size in bytes and, for a PDF, how many pages it has. A folder gives the files inside it.",
            "inputSchema": {
                "type": "object",
                "properties": { "paths": paths },
                "required": ["paths"]
            },
            "annotations": { "readOnlyHint": true, "openWorldHint": false }
        },
        {
            "name": "compress_files",
            "title": "Compress",
            "description": "Makes images and PDFs lighter. A file is saved only if it ends up lighter than the original. Images keep their format unless `image_format` is given; PDFs get the photos inside recompressed and the text stays sharp.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "paths": paths,
                    "image_format": { "type": "string", "enum": ["jpg", "png", "webp", "avif"], "description": "Format for the images. Default: the one each image has." },
                    "quality": { "type": "integer", "minimum": 30, "maximum": 100, "description": "Image quality. Default 80. PNG ignores it." },
                    "max_side": { "type": "integer", "minimum": 16, "maximum": 20000, "description": "Longest side of the images in pixels. Smaller images are not enlarged. Default: unchanged." },
                    "pdf_level": { "type": "string", "enum": ["balanced", "smallest"], "description": "balanced is barely noticeable (default); smallest is for email or chat." },
                    "dest": dest
                },
                "required": ["paths"]
            },
            "annotations": writes
        },
        {
            "name": "convert_files",
            "title": "Change format",
            "description": "Converts images to another image format or to a one-page PDF each, PDFs to page images, to Markdown text or to one PDF per page, text files to Markdown, and CSV or TSV tables to Excel, PDF or Markdown. The text of a scanned PDF is read with the recognition built into Windows.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "paths": paths,
                    "images_to": { "type": "string", "enum": ["jpg", "png", "webp", "avif", "pdf"], "description": "Target for the images. Default jpg." },
                    "pdf_to": { "type": "string", "enum": ["jpg", "png", "markdown", "split"], "description": "Target for the PDFs: page images in a new folder (jpg, png), a .md file (markdown) or one PDF per page in a new folder (split). Default markdown." },
                    "tables_to": { "type": "string", "enum": ["xlsx", "pdf", "markdown"], "description": "Target for the CSV and TSV files. Default xlsx." },
                    "dest": dest
                },
                "required": ["paths"]
            },
            "annotations": writes
        },
        {
            "name": "resize_images",
            "title": "Resize images",
            "description": "Makes images smaller in pixels, keeping their proportions and format. Images already smaller than `max_side` are not enlarged.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "paths": paths,
                    "max_side": { "type": "integer", "minimum": 16, "maximum": 20000, "description": "Longest side in pixels." },
                    "dest": dest
                },
                "required": ["paths", "max_side"]
            },
            "annotations": writes
        },
        {
            "name": "join_into_pdf",
            "title": "Join into one PDF",
            "description": "Joins PDFs and images into a single PDF, in the order given. Each image takes one page. Needs two files, or one image.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "paths": paths,
                    "name": { "type": "string", "description": "Name of the new PDF, without extension. Default: the first file's name plus a suffix." },
                    "dest": dest
                },
                "required": ["paths"]
            },
            "annotations": writes
        },
        {
            "name": "edit_pdf_pages",
            "title": "Edit PDF pages",
            "description": "Saves a new PDF with the listed pages only, in the listed order. Use it to reorder, rotate or remove pages. Pages not listed are left out.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Absolute path of the PDF." },
                    "pages": {
                        "type": "array",
                        "minItems": 1,
                        "items": {
                            "type": "object",
                            "properties": {
                                "page": { "type": "integer", "minimum": 1, "description": "Page number in the original, from 1." },
                                "rotate": { "type": "integer", "enum": [0, 90, 180, 270], "description": "Degrees to turn it clockwise. Default 0." }
                            },
                            "required": ["page"]
                        }
                    },
                    "dest": dest
                },
                "required": ["path", "pages"]
            },
            "annotations": writes
        },
        {
            "name": "read_pdf_text",
            "title": "Read PDF text",
            "description": "Lists the text of one page of a PDF in spans, each with its index, its position in points from the top left of the page as seen (y is the baseline), its size and its font. Use the index with edit_pdf_text to rewrite a span. Rotated text and scanned pages have no spans: turnedPieces counts the rotated text left out. signed is true when the PDF has a digital signature, which editing invalidates.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Absolute path of the PDF." },
                    "page": { "type": "integer", "minimum": 1, "description": "Page number, from 1." }
                },
                "required": ["path", "page"]
            },
            "annotations": { "readOnlyHint": true, "openWorldHint": false }
        },
        {
            "name": "edit_pdf_text",
            "title": "Edit PDF text",
            "description": "Saves a new PDF with text rewritten or added. With `replaces`, the span with that index (from read_pdf_text) is removed from the file and the new text takes its place, with its size, font and color unless given. Without it, the text is added at x and y. An empty text with `replaces` only deletes the span. Fonts are Arial (sans), Times (serif) or Courier (mono). Only for documents the person is allowed to change.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Absolute path of the PDF." },
                    "edits": {
                        "type": "array",
                        "minItems": 1,
                        "items": {
                            "type": "object",
                            "properties": {
                                "page": { "type": "integer", "minimum": 1, "description": "Page number, from 1." },
                                "text": { "type": "string", "description": "The new text. A line break starts another line." },
                                "replaces": { "type": "integer", "minimum": 0, "description": "Index of the span to rewrite, from read_pdf_text." },
                                "x": { "type": "number", "description": "Points from the left edge. Needed without `replaces`." },
                                "y": { "type": "number", "description": "Baseline, in points from the top edge. Needed without `replaces`." },
                                "size": { "type": "number", "minimum": 4, "maximum": 96, "description": "Font size in points. Default 12, or the span's." },
                                "font": { "type": "string", "enum": ["sans", "serif", "mono"] },
                                "bold": { "type": "boolean" },
                                "color": { "type": "string", "description": "Color as #rrggbb. Default black, or the span's." }
                            },
                            "required": ["page", "text"]
                        }
                    },
                    "dest": dest
                },
                "required": ["path", "edits"]
            },
            "annotations": writes
        }
    ])
}

type Fault = (i32, String);

/// Lo que se devuelve cuando la tarea no pudo empezar: el asistente lee por qué.
fn refusal(text: &str) -> Value {
    json!({ "content": [{ "type": "text", "text": text }], "isError": true })
}

fn call(params: &Value, names: &Names) -> Result<Value, Fault> {
    let name = params.get("name").and_then(Value::as_str).unwrap_or("");
    let arguments = params
        .get("arguments")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let work: fn(Value, &Names) -> Result<Value, String> = match name {
        "list_files" => list_files,
        "compress_files" => compress_files,
        "convert_files" => convert_files,
        "resize_images" => resize_images,
        "join_into_pdf" => join_into_pdf,
        "edit_pdf_pages" => edit_pdf_pages,
        "read_pdf_text" => read_pdf_text,
        "edit_pdf_text" => edit_pdf_text,
        _ => return Err((INVALID_PARAMS, format!("Unknown tool: {name}"))),
    };
    Ok(match work(arguments, names) {
        Ok(report) => json!({ "content": [{ "type": "text", "text": report.to_string() }] }),
        Err(reason) => refusal(&reason),
    })
}

fn read<T: for<'a> Deserialize<'a>>(arguments: Value) -> Result<T, String> {
    serde_json::from_value(arguments).map_err(|error| format!("Invalid arguments: {error}"))
}

/// Qué pasó, dicho para que el asistente se lo cuente a la persona.
fn explain(error: JobError) -> &'static str {
    match error {
        JobError::Read => "The file could not be read. Check the path.",
        JobError::Unsupported => "Livi does not open this kind of file.",
        JobError::Decode => "The file is damaged or incomplete.",
        JobError::Encode => "The file could not be converted.",
        JobError::Write => "The new file could not be saved. Check that the folder allows writing.",
        JobError::Folder => "The destination folder does not exist and could not be created.",
        JobError::Codec => {
            "Windows is missing the image extension for this format. They are in Microsoft Store: HEIF and HEVC for HEIC photos, AV1 for AVIF."
        }
        JobError::Locked => "The PDF has a password. It needs a copy without one.",
        JobError::NoText => "The PDF has no text: it looks scanned.",
        JobError::NoMark => "The PDF has no watermark that can be removed.",
        JobError::Empty => "The file is empty.",
        JobError::Limit => "The table does not fit in that format. Try another one.",
        JobError::Letters => {
            "The table has letters the PDF cannot write, such as emoji. Convert it to xlsx instead."
        }
        JobError::Cancelled => "Cancelled.",
    }
}

fn failed(path: &str, error: JobError) -> Value {
    json!({ "file": path, "error": error, "detail": explain(error) })
}

fn outcome(path: &str, result: Result<Option<Saved>, JobError>) -> Value {
    let before = fs::metadata(path).ok().map(|metadata| metadata.len());
    match result {
        Ok(Some(saved)) => json!({
            "file": path,
            "saved": saved.path,
            "bytes_before": before,
            "bytes_after": saved.bytes,
        }),
        Ok(None) => json!({
            "file": path,
            "saved": null,
            "note": "Nothing was saved: the result would not be lighter than, or different from, the original.",
        }),
        Err(error) => failed(path, error),
    }
}

/// Un asistente suele escribir las rutas con `/`, y el lector de PDF de Windows solo
/// las acepta con `\`: se pasan a la forma del sistema antes de usarlas.
fn native(path: &str) -> String {
    let path: PathBuf = Path::new(path).components().collect();
    path.to_string_lossy().into_owned()
}

fn natives(paths: &[String]) -> Vec<String> {
    paths.iter().map(|path| native(path)).collect()
}

/// La carpeta de destino, lista para recibir archivos.
fn folder(dest: &Option<String>) -> Result<Option<&Path>, String> {
    if dest
        .as_deref()
        .is_some_and(|dest| !Path::new(dest).is_absolute())
    {
        return Err("`dest` must be an absolute path.".to_owned());
    }
    jobs::ready_dest(dest).map_err(|error| explain(error).to_owned())
}

/// Corre `work` sobre cada archivo, varios a la vez, y devuelve un resultado por archivo
/// en el orden pedido. Una ruta relativa no se adivina: depende de dónde arrancó Livi.
fn each(
    paths: &[String],
    work: impl Fn(&str, FileKind) -> Result<Option<Saved>, JobError> + Sync,
) -> Value {
    let paths = &natives(paths);
    let done = Mutex::new(HashMap::new());
    jobs::for_each_parallel(paths, &|| false, |path| {
        let report = if !Path::new(path).is_absolute() {
            json!({ "file": path, "error": "read", "detail": "The path must be absolute." })
        } else {
            match files::kind_of(Path::new(path)) {
                Some(kind) => outcome(path, jobs::guarded(|| work(path, kind))),
                None => failed(path, JobError::Unsupported),
            }
        };
        if let Ok(mut done) = done.lock() {
            done.insert(path.to_owned(), report);
        }
    });
    let mut done = done.into_inner().unwrap_or_default();
    json!({ "results": paths.iter().filter_map(|path| done.remove(path)).collect::<Vec<_>>() })
}

#[derive(Deserialize)]
struct Listing {
    paths: Vec<String>,
}

fn list_files(arguments: Value, _: &Names) -> Result<Value, String> {
    let Listing { paths } = read(arguments)?;
    let found = files::inspect(&natives(&paths));
    let listed: Vec<Value> = found
        .files
        .iter()
        .map(|file| {
            let pages = (file.kind == FileKind::Pdf)
                .then(|| fs::read(&file.path).ok())
                .flatten()
                .and_then(|bytes| jobs::guarded(|| pdf::page_count(&bytes)).ok());
            json!({ "file": file.path, "kind": file.kind, "bytes": file.bytes, "pages": pages })
        })
        .collect();
    Ok(json!({ "files": listed, "not_supported": found.skipped }))
}

#[derive(Deserialize)]
struct Compress {
    paths: Vec<String>,
    image_format: Option<Format>,
    quality: Option<u8>,
    max_side: Option<u32>,
    pdf_level: Option<PdfLevel>,
    dest: Option<String>,
}

fn compress_files(arguments: Value, names: &Names) -> Result<Value, String> {
    let asked: Compress = read(arguments)?;
    let dest = asked.dest.as_deref().map(native);
    let dest = folder(&dest)?;
    let options = ImageOptions {
        format: asked.image_format,
        quality: asked.quality.unwrap_or(80).clamp(30, 100),
        max_side: asked.max_side,
    };
    let level = asked.pdf_level.unwrap_or(PdfLevel::Balanced);
    Ok(each(&asked.paths, |path, kind| match kind {
        FileKind::Image => jobs::image_one(path, &options, true, names.shrink, dest),
        FileKind::Pdf => {
            let compress = PdfOperation::Compress { level };
            jobs::pdf_one(path, compress, names.shrink, dest, &|| false)
        }
        FileKind::Text | FileKind::Table => Err(JobError::Unsupported),
    }))
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
enum ImageTarget {
    Jpg,
    Png,
    Webp,
    Avif,
    Pdf,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
enum PdfTarget {
    Jpg,
    Png,
    Markdown,
    Split,
}

#[derive(Deserialize)]
struct Convert {
    paths: Vec<String>,
    images_to: Option<ImageTarget>,
    pdf_to: Option<PdfTarget>,
    tables_to: Option<Target>,
    dest: Option<String>,
}

fn convert_files(arguments: Value, names: &Names) -> Result<Value, String> {
    let asked: Convert = read(arguments)?;
    let dest = asked.dest.as_deref().map(native);
    let dest = folder(&dest)?;
    let images_to = asked.images_to.unwrap_or(ImageTarget::Jpg);
    let pdf_to = asked.pdf_to.unwrap_or(PdfTarget::Markdown);
    let tables_to = asked.tables_to.unwrap_or(Target::Xlsx);
    let image = |path: &str, format: Format| {
        let options = ImageOptions {
            format: Some(format),
            quality: 85,
            max_side: None,
        };
        jobs::image_one(path, &options, false, names.convert, dest)
    };
    let pages = |path: &str, format: Format| {
        let images = PdfOperation::Images { format };
        jobs::pdf_one(path, images, names.images, dest, &|| false)
    };
    Ok(each(&asked.paths, |path, kind| {
        match (kind, images_to, pdf_to) {
            (FileKind::Image, ImageTarget::Jpg, _) => image(path, Format::Jpg),
            (FileKind::Image, ImageTarget::Png, _) => image(path, Format::Png),
            (FileKind::Image, ImageTarget::Webp, _) => image(path, Format::Webp),
            (FileKind::Image, ImageTarget::Avif, _) => image(path, Format::Avif),
            (FileKind::Image, ImageTarget::Pdf, _) => {
                jobs::image_to_pdf(path, names.convert, dest, &|| false)
            }
            (FileKind::Pdf, _, PdfTarget::Jpg) => pages(path, Format::Jpg),
            (FileKind::Pdf, _, PdfTarget::Png) => pages(path, Format::Png),
            (FileKind::Pdf, _, PdfTarget::Split) => {
                jobs::pdf_one(path, PdfOperation::Split, names.split, dest, &|| false)
            }
            (FileKind::Pdf, _, PdfTarget::Markdown) | (FileKind::Text, _, _) => {
                jobs::markdown_one(path, names.convert, dest)
            }
            (FileKind::Table, _, _) => {
                jobs::table_one(path, tables_to, names.convert, dest, &|| false)
            }
        }
    }))
}

#[derive(Deserialize)]
struct Resize {
    paths: Vec<String>,
    max_side: u32,
    dest: Option<String>,
}

fn resize_images(arguments: Value, _: &Names) -> Result<Value, String> {
    let asked: Resize = read(arguments)?;
    let dest = asked.dest.as_deref().map(native);
    let dest = folder(&dest)?;
    if !(16..=20000).contains(&asked.max_side) {
        return Err("`max_side` goes from 16 to 20000 pixels.".to_owned());
    }
    let options = ImageOptions {
        format: None,
        quality: 90,
        max_side: Some(asked.max_side),
    };
    let suffix = format!("{}px", asked.max_side);
    Ok(each(&asked.paths, |path, kind| match kind {
        FileKind::Image => jobs::image_one(path, &options, false, &suffix, dest),
        _ => Err(JobError::Unsupported),
    }))
}

#[derive(Deserialize)]
struct Join {
    paths: Vec<String>,
    name: Option<String>,
    dest: Option<String>,
}

fn join_into_pdf(arguments: Value, names: &Names) -> Result<Value, String> {
    let asked: Join = read(arguments)?;
    let dest = asked.dest.as_deref().map(native);
    let dest = folder(&dest)?;
    let paths = natives(&asked.paths);
    let kinds: Vec<_> = paths
        .iter()
        .map(|path| files::kind_of(Path::new(path)).filter(|_| Path::new(path).is_absolute()))
        .collect();
    if kinds
        .iter()
        .any(|kind| !matches!(kind, Some(FileKind::Image | FileKind::Pdf)))
    {
        return Err("Only images and PDFs can be joined, given as absolute paths.".to_owned());
    }
    if paths.len() < 2 && kinds.first() != Some(&Some(FileKind::Image)) {
        return Err("Joining needs two files, or one image.".to_owned());
    }
    let name = asked.name.as_deref();
    jobs::guarded(|| jobs::combine_all(&paths, convert::join, names.join, name, dest, &|| false))
        .map(|saved| json!({ "saved": saved, "files": paths }))
        .map_err(|error| explain(error).to_owned())
}

#[derive(Deserialize)]
struct Page {
    page: u32,
    #[serde(default)]
    rotate: u16,
}

#[derive(Deserialize)]
struct Edit {
    path: String,
    pages: Vec<Page>,
    dest: Option<String>,
}

fn edit_pdf_pages(arguments: Value, names: &Names) -> Result<Value, String> {
    let asked: Edit = read(arguments)?;
    let dest = asked.dest.as_deref().map(native);
    let dest = folder(&dest)?;
    let path = native(&asked.path);
    if !Path::new(&path).is_absolute() {
        return Err("`path` must be an absolute path.".to_owned());
    }
    if asked.pages.is_empty() {
        return Err("List at least one page.".to_owned());
    }
    if asked
        .pages
        .iter()
        .any(|page| page.page == 0 || page.rotate % 90 != 0)
    {
        return Err("Pages count from 1 and turn by 0, 90, 180 or 270 degrees.".to_owned());
    }
    let pages: Vec<PageEdit> = asked
        .pages
        .iter()
        .map(|page| PageEdit {
            index: page.page - 1,
            rotate: page.rotate % 360,
        })
        .collect();
    let saved = jobs::guarded(|| jobs::pages_one(&path, &pages, None, names.pages, dest));
    Ok(outcome(&path, saved.map(Some)))
}

#[derive(Deserialize)]
struct PageOf {
    path: String,
    page: usize,
}

fn absolute(path: &str) -> Result<String, String> {
    let path = native(path);
    if Path::new(&path).is_absolute() {
        Ok(path)
    } else {
        Err("`path` must be an absolute path.".to_owned())
    }
}

fn read_pdf_text(arguments: Value, _: &Names) -> Result<Value, String> {
    let asked: PageOf = read(arguments)?;
    let path = absolute(&asked.path)?;
    if asked.page == 0 {
        return Err("Pages count from 1.".to_owned());
    }
    let found = jobs::guarded(|| {
        let input = fs::read(&path).map_err(|_| JobError::Read)?;
        pdf_text::page_text(&input, asked.page - 1)
    })
    .map_err(|error| explain(error).to_owned())?;
    let spans: Vec<Value> = found
        .spans
        .iter()
        .enumerate()
        .map(|(index, span)| {
            json!({
                "index": index, "text": span.text, "x": span.x, "y": span.y,
                "width": span.width, "size": span.size, "font": span.font, "bold": span.bold,
            })
        })
        .collect();
    Ok(json!({
        "width": found.width, "height": found.height, "spans": spans,
        "turnedPieces": found.turned, "signed": found.signed,
    }))
}

#[derive(Deserialize)]
struct TextAsked {
    page: u32,
    text: String,
    replaces: Option<u32>,
    x: Option<f32>,
    y: Option<f32>,
    size: Option<f32>,
    font: Option<Family>,
    bold: Option<bool>,
    color: Option<String>,
}

#[derive(Deserialize)]
struct TextEdits {
    path: String,
    edits: Vec<TextAsked>,
    dest: Option<String>,
}

/// "#1a4fa0" en RGB de 0 a 1.
fn rgb(hex: &str) -> Option<[f32; 3]> {
    let hex = hex.trim().trim_start_matches('#');
    if hex.len() != 6 {
        return None;
    }
    let part = |at: usize| u8::from_str_radix(hex.get(at..at + 2)?, 16).ok();
    Some([part(0)?, part(2)?, part(4)?].map(|value| f32::from(value) / 255.0))
}

fn edit_pdf_text(arguments: Value, names: &Names) -> Result<Value, String> {
    let asked: TextEdits = read(arguments)?;
    let dest = asked.dest.as_deref().map(native);
    let dest = folder(&dest)?;
    let path = absolute(&asked.path)?;
    if asked.edits.is_empty() {
        return Err("List at least one edit.".to_owned());
    }
    let input = fs::read(&path).map_err(|_| explain(JobError::Read).to_owned())?;
    let total =
        jobs::guarded(|| pdf::page_count(&input)).map_err(|error| explain(error).to_owned())?;
    // Lo que no se dice de un tramo reescrito sale del tramo mismo.
    let mut pages: HashMap<u32, pdf_text::PageText> = HashMap::new();
    let mut edits = Vec::with_capacity(asked.edits.len());
    for edit in asked.edits {
        if edit.page == 0 || edit.page as usize > total {
            return Err(format!("The PDF has {total} pages; pages count from 1."));
        }
        let page = edit.page - 1;
        let color = match edit.color.as_deref() {
            Some(hex) => Some(rgb(hex).ok_or("Colors go as #rrggbb.")?),
            None => None,
        };
        let span = match edit.replaces {
            Some(index) => {
                let found = match pages.entry(page) {
                    std::collections::hash_map::Entry::Occupied(entry) => entry.into_mut(),
                    std::collections::hash_map::Entry::Vacant(entry) => entry.insert(
                        jobs::guarded(|| pdf_text::page_text(&input, page as usize))
                            .map_err(|error| explain(error).to_owned())?,
                    ),
                };
                let span = found.spans.get(index as usize).ok_or(
                    "There is no span with that index on that page. Use read_pdf_text first.",
                )?;
                Some((
                    span.x,
                    span.y,
                    span.size,
                    span.family,
                    span.bold,
                    span.color,
                ))
            }
            None => None,
        };
        let (x, y) = match (edit.x, edit.y, span) {
            (Some(x), Some(y), _) => (x, y),
            (_, _, Some((x, y, ..))) => (x, y),
            _ => return Err("A new text needs x and y.".to_owned()),
        };
        edits.push(TextEdit {
            page,
            x,
            y,
            // Solo se limita el tamaño pedido: el de un tramo reescrito queda como estaba.
            size: edit
                .size
                .map(|size| size.clamp(4.0, 96.0))
                .or(span.map(|s| s.2))
                .unwrap_or(12.0),
            text: edit.text,
            family: edit.font.or(span.map(|s| s.3)).unwrap_or(Family::Sans),
            bold: edit.bold.or(span.map(|s| s.4)).unwrap_or(false),
            color: color.or(span.map(|s| s.5)).unwrap_or([0.0; 3]),
            replaces: edit.replaces,
        });
    }
    let saved = jobs::guarded(|| jobs::text_one(&path, &edits, total, names.write, dest));
    Ok(outcome(&path, saved.map(Some)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn talk(lines: &[Value]) -> Vec<Value> {
        let input: String = lines.iter().map(|line| format!("{line}\n")).collect();
        let mut output = Vec::new();
        serve(input.as_bytes(), &mut output);
        String::from_utf8(output)
            .unwrap()
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect()
    }

    fn request(id: u32, method: &str, params: Value) -> Value {
        json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })
    }

    /// El texto que devuelve una herramienta, ya leído como JSON.
    fn report(reply: &Value) -> Value {
        let text = reply["result"]["content"][0]["text"].as_str().unwrap();
        serde_json::from_str(text).unwrap()
    }

    fn folder_with_photo(name: &str) -> (std::path::PathBuf, String) {
        let root = std::env::temp_dir().join(format!("livi-mcp-{name}-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let photo = root.join("foto.png");
        image::RgbImage::from_fn(200, 120, |x, y| image::Rgb([x as u8, y as u8, 90]))
            .save(&photo)
            .unwrap();
        (root, photo.to_string_lossy().into_owned())
    }

    #[test]
    fn reads_and_rewrites_the_text_of_a_pdf() {
        let root = std::env::temp_dir().join(format!("livi-mcp-text-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let input = root.join("hoja.pdf");
        fs::write(&input, crate::pdf::tests::sample(1)).unwrap();
        let path = input.to_string_lossy().into_owned();

        let read = read_pdf_text(json!({ "path": path, "page": 1 }), &SPANISH).unwrap();
        assert_eq!(read["spans"][0]["text"], "1");
        let edit = json!({
            "path": path,
            "edits": [
                { "page": 1, "text": "Uno", "replaces": 0 },
                { "page": 1, "text": "Firma", "x": 72, "y": 200, "color": "#1a4fa0" },
            ],
        });
        let saved = edit_pdf_text(edit, &SPANISH).unwrap();
        let output = saved["saved"].as_str().unwrap();
        assert!(output.ends_with("hoja-editado.pdf"), "{saved}");
        let after = read_pdf_text(json!({ "path": output, "page": 1 }), &SPANISH).unwrap();
        let texts: Vec<&str> = after["spans"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|span| span["text"].as_str())
            .collect();
        assert_eq!(texts, ["Uno", "Firma"]);

        let wrong = json!({ "path": path, "edits": [{ "page": 1, "text": "x" }] });
        assert!(edit_pdf_text(wrong, &SPANISH).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn greets_lists_its_tools_and_ignores_notifications() {
        let replies = talk(&[
            request(1, "initialize", json!({ "protocolVersion": "2025-03-26" })),
            json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
            request(2, "tools/list", json!({})),
            request(3, "resources/list", json!({})),
        ]);
        assert_eq!(replies.len(), 3);
        assert_eq!(replies[0]["result"]["protocolVersion"], "2025-03-26");
        assert_eq!(replies[0]["result"]["serverInfo"]["name"], "livi");
        let tools = replies[1]["result"]["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 8);
        assert!(
            tools
                .iter()
                .all(|tool| tool["inputSchema"]["type"] == "object")
        );
        assert_eq!(replies[2]["error"]["code"], METHOD_NOT_FOUND);
    }

    #[test]
    fn an_unknown_version_gets_the_newest_one_and_a_broken_line_an_error() {
        let replies = talk(&[request(
            1,
            "initialize",
            json!({ "protocolVersion": "1999-01-01" }),
        )]);
        assert_eq!(replies[0]["result"]["protocolVersion"], VERSIONS[0]);

        let mut output = Vec::new();
        serve("esto no es JSON\n".as_bytes(), &mut output);
        let reply: Value = serde_json::from_slice(&output).unwrap();
        assert_eq!(reply["error"]["code"], PARSE_ERROR);
    }

    #[test]
    fn converts_a_photo_and_leaves_the_original_alone() {
        let (root, photo) = folder_with_photo("convertir");
        let before = fs::read(&photo).unwrap();
        let arguments = json!({ "paths": [photo, "relativa.png"], "images_to": "pdf" });
        let call = json!({ "name": "convert_files", "arguments": arguments });
        let replies = talk(&[request(1, "tools/call", call)]);

        let results = report(&replies[0])["results"].clone();
        let saved = Path::new(results[0]["saved"].as_str().unwrap()).to_owned();
        assert_eq!(saved.parent(), Some(root.as_path()));
        assert_eq!(saved.extension().unwrap(), "pdf");
        assert!(saved.exists());
        assert_eq!(fs::read(&photo).unwrap(), before);
        assert_eq!(results[1]["error"], "read");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn resizes_into_the_folder_asked_for() {
        let (root, photo) = folder_with_photo("tamano");
        let dest = root.join("salida");
        let arguments = json!({ "paths": [photo], "max_side": 100, "dest": dest });
        let call = json!({ "name": "resize_images", "arguments": arguments });
        let replies = talk(&[request(1, "tools/call", call)]);

        let results = report(&replies[0])["results"].clone();
        assert_eq!(
            Path::new(results[0]["saved"].as_str().unwrap()),
            dest.join("foto-100px.png")
        );
        assert_eq!(
            image::image_dimensions(dest.join("foto-100px.png")).unwrap(),
            (100, 60)
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn paths_written_with_slashes_become_windows_paths() {
        assert_eq!(
            native("C:/Fotos/viaje 1/foto.jpg"),
            "C:\\Fotos\\viaje 1\\foto.jpg"
        );
        assert_eq!(native("C:\\Fotos\\foto.jpg"), "C:\\Fotos\\foto.jpg");
    }

    #[test]
    fn a_task_that_cannot_start_says_why() {
        let join = json!({ "name": "join_into_pdf", "arguments": { "paths": ["C:\\a\\uno.pdf"] } });
        let wrong = json!({ "name": "resize_images", "arguments": { "paths": "foto.png" } });
        let missing = json!({ "name": "borrar_todo", "arguments": {} });
        let replies = talk(&[
            request(1, "tools/call", join),
            request(2, "tools/call", wrong),
            request(3, "tools/call", missing),
        ]);
        assert_eq!(replies[0]["result"]["isError"], true);
        assert_eq!(replies[1]["result"]["isError"], true);
        assert_eq!(replies[2]["error"]["code"], INVALID_PARAMS);
    }
}
