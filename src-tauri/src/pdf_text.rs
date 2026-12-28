//! Texto de un PDF: dónde está cada línea, para cambiarla, y texto nuevo encima de
//! las páginas. Lo que se cambia sale del archivo de verdad, no queda tapado. Lo
//! nuevo va con las fuentes que trae cualquier lector de PDF.

use std::collections::{BTreeMap, HashMap};

use lopdf::content::{Content, Operation};
use lopdf::{Dictionary, Document, Object, ObjectId, Stream, StringFormat, dictionary};
use serde::{Deserialize, Serialize};

use crate::jobs::JobError;
use crate::markdown::{self, FontCache, PAGE_LIMIT, Piece};
use crate::pdf;

/// Alto del renglón del texto nuevo, en cuerpos de letra. La pantalla usa el mismo.
const LINE_HEIGHT: f32 = 1.2;
/// Topes contra pedidos armados para colgar la app.
const MAX_EDITS: usize = 5_000;
const MAX_CHARS: usize = 20_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Family {
    Sans,
    Serif,
    Mono,
}

/// Un tramo de texto de la página, en puntos desde la esquina de arriba a la
/// izquierda de la página como se ve (ya girada). `y` es la línea de base.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Span {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub size: f32,
    pub text: String,
    pub family: Family,
    pub bold: bool,
    pub color: [f32; 3],
    /// El nombre de la letra original, para decir cuál se reemplaza.
    pub font: String,
    /// La fuente disfraza sus letras y no se pudo leer lo que se ve: el texto no es
    /// el real.
    pub scrambled: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageText {
    /// Medidas de la página como se ve, en puntos.
    pub width: f32,
    pub height: f32,
    pub spans: Vec<Span>,
    /// Cuántos pedazos de texto girado se saltearon: no se pueden cambiar.
    pub turned: usize,
    /// El PDF tiene firma digital: al guardar, la firma deja de valer.
    pub signed: bool,
}

/// Un texto para escribir. Con `replaces`, ocupa el lugar de ese tramo de la página,
/// que se borra; vacío, solo se borra.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextEdit {
    /// Página del PDF, desde 0.
    pub page: u32,
    pub x: f32,
    /// Línea de base del primer renglón.
    pub y: f32,
    pub size: f32,
    pub text: String,
    pub family: Family,
    pub bold: bool,
    pub color: [f32; 3],
    pub replaces: Option<u32>,
}

/// Cómo se pasa del espacio de la página al de la pantalla: el recorte y el giro.
#[derive(Clone, Copy, Debug)]
struct View {
    x0: f32,
    y0: f32,
    x1: f32,
    y1: f32,
    turn: i64,
}

fn rect(document: &Document, page: ObjectId, key: &[u8]) -> Option<[f32; 4]> {
    let value = pdf::inherited(document, page, key)?;
    let value = match value {
        Object::Reference(id) => document.get_object(id).ok()?.clone(),
        other => other,
    };
    let items = value.as_array().ok()?;
    let mut out = [0.0; 4];
    for (slot, item) in out.iter_mut().zip(items) {
        let item = match item {
            Object::Reference(id) => document.get_object(*id).ok()?,
            other => other,
        };
        *slot = item.as_float().ok()?;
    }
    (items.len() >= 4 && out.iter().all(|n| n.is_finite())).then_some(out)
}

impl View {
    fn of(document: &Document, page: ObjectId) -> View {
        let [a, b, c, d] = rect(document, page, b"CropBox")
            .or_else(|| rect(document, page, b"MediaBox"))
            .unwrap_or([0.0, 0.0, 612.0, 792.0]);
        let turn = pdf::inherited(document, page, b"Rotate")
            .map(|value| pdf::number(document, &value))
            .unwrap_or(0);
        View {
            x0: a.min(c),
            y0: b.min(d),
            x1: a.max(c),
            y1: b.max(d),
            // Solo valen los cuartos de vuelta; lo demás se redondea al más cercano.
            turn: ((turn.rem_euclid(360) + 45) / 90 * 90) % 360,
        }
    }

    fn width(&self) -> f32 {
        self.x1 - self.x0
    }

    fn height(&self) -> f32 {
        self.y1 - self.y0
    }

    /// Ancho y alto como se ve la página.
    fn size(&self) -> (f32, f32) {
        match self.turn {
            90 | 270 => (self.height(), self.width()),
            _ => (self.width(), self.height()),
        }
    }

    fn to_display(self, x: f32, y: f32) -> (f32, f32) {
        let (w, h) = (self.width(), self.height());
        let (dx, dy) = (x - self.x0, self.y1 - y);
        match self.turn {
            90 => (h - dy, dx),
            180 => (w - dx, h - dy),
            270 => (dy, w - dx),
            _ => (dx, dy),
        }
    }

    fn to_page(self, x: f32, y: f32) -> (f32, f32) {
        let (w, h) = (self.width(), self.height());
        let (dx, dy) = match self.turn {
            90 => (y, h - x),
            180 => (w - x, h - y),
            270 => (w - y, x),
            _ => (x, y),
        };
        (self.x0 + dx, self.y1 - dy)
    }
}

/// Familia y peso parecidos a los de la fuente original, por su nombre.
fn style_of(name: &str) -> (Family, bool) {
    // Las fuentes recortadas llevan un prefijo: ABCDEF+Arial-BoldMT.
    let lower = name.rsplit('+').next().unwrap_or(name).to_ascii_lowercase();
    let has = |words: &[&str]| words.iter().any(|word| lower.contains(word));
    let family = if has(&["courier", "mono", "consol", "menlo"]) {
        Family::Mono
    } else if !lower.contains("sans")
        && has(&[
            "times", "serif", "georgia", "garamond", "cambria", "palatino", "minion", "roman",
            "book",
        ])
    {
        Family::Serif
    } else {
        Family::Sans
    };
    let bold = has(&["bold", "black", "heavy", "semibold", "demi"]);
    (family, bold)
}

/// Cómo se ve un pedazo: familia, peso y color. Dos pedazos con otro aspecto no van
/// en el mismo tramo.
#[derive(Clone, Copy, PartialEq)]
struct Look {
    family: Family,
    bold: bool,
    color: [u8; 3],
}

impl Look {
    fn of(piece: &Piece) -> Look {
        let (family, bold) = style_of(&piece.font);
        Look {
            family,
            bold,
            color: piece.color.map(|part| (part * 255.0).round() as u8),
        }
    }
}

/// El nombre de una fuente como lo reconoce una persona: "ABCDEF+TimesNewRomanPS-BoldMT"
/// pasa a "Times New Roman".
fn font_label(name: &str) -> String {
    let name = name.rsplit('+').next().unwrap_or(name);
    let name = name.split(['-', ',']).next().unwrap_or(name);
    let name = name
        .trim_end_matches("MT")
        .trim_end_matches("PS")
        .trim_end_matches("Std");
    let mut out = String::new();
    let mut previous: Option<char> = None;
    for letter in name.chars() {
        if letter.is_uppercase() && previous.is_some_and(char::is_lowercase) {
            out.push(' ');
        }
        out.push(letter);
        previous = Some(letter);
    }
    out
}

/// Un tramo de la página y lo que hay que tocar del contenido para borrarlo:
/// cada texto con su operación y lo que corre, para que lo demás no se mueva.
struct Found {
    span: Span,
    cuts: Vec<Cut>,
}

#[derive(Clone, Copy)]
struct Cut {
    op: usize,
    part: Option<usize>,
    kern: f32,
}

/// Los tramos de texto que se ven derechos en la página, de arriba hacia abajo,
/// y cuántos pedazos con letras quedaron afuera por estar girados.
/// El número de cada uno en la lista es lo que lo nombra al guardar.
fn spans_of<'a>(
    document: &'a Document,
    page: ObjectId,
    view: View,
    cache: &mut FontCache<'a>,
) -> (Vec<Found>, usize) {
    let mut turned = 0;
    let mut pieces: Vec<Piece> = markdown::page_pieces(document, page, cache)
        .into_iter()
        .filter_map(|piece| {
            if piece.invisible {
                return None;
            }
            let [a, b, c, d, e, f] = piece.start;
            let (x, y) = view.to_display(e, f);
            let (rx, ry) = view.to_display(e + a, f + b);
            let (ux, uy) = view.to_display(e + c, f + d);
            let (run, rise) = (rx - x, ry - y);
            let (lean, up) = (ux - x, uy - y);
            // Solo lo que se lee derecho en la pantalla: ni girado, ni espejado.
            let upright =
                run > 0.0 && rise.abs() <= run * 0.02 && up < 0.0 && lean.abs() <= -up * 0.02;
            if !upright {
                if !piece.text.trim().is_empty() {
                    turned += 1;
                }
                return None;
            }
            let (end, _) = view.to_display(piece.end, piece.end_y);
            Some(Piece { x, end, y, ..piece })
        })
        .collect();

    pieces.sort_by(|a, b| a.y.total_cmp(&b.y).then(a.x.total_cmp(&b.x)));
    let mut rows: Vec<(f32, f32, Vec<Piece>)> = Vec::new();
    for piece in pieces {
        match rows.last_mut() {
            Some((y, size, row)) if (*y - piece.y).abs() <= size.max(piece.size) * 0.4 => {
                *size = size.max(piece.size);
                row.push(piece);
            }
            _ => rows.push((piece.y, piece.size, vec![piece])),
        }
    }

    let mut found = Vec::new();
    for (_, size, mut row) in rows {
        row.sort_by(|a, b| a.x.total_cmp(&b.x));
        let mut parts: Vec<Vec<Piece>> = Vec::new();
        let mut end = f32::MIN;
        let mut look: Option<Look> = None;
        for piece in row {
            // Un hueco grande separa tramos: un rótulo y su valor, columnas de una tabla.
            // Un espacio entre palabras mide un cuarto de cuerpo; un cuerpo entero ya es otra columna.
            let wide_gap = piece.x - end > size * 0.9;
            // Otro estilo también es otro tramo: en "Fecha: 12 de mayo" con el rótulo en
            // negrita, cada parte se cambia sin perder la suya. Los espacios no cuentan.
            let blank = piece.text.trim().is_empty();
            let restyled = !blank && look.is_some_and(|look| look != Look::of(&piece));
            if !blank {
                look = Some(Look::of(&piece));
            }
            end = end.max(piece.end);
            match parts.last_mut() {
                Some(part) if !wide_gap && !restyled => part.push(piece),
                _ => parts.push(vec![piece]),
            }
        }
        for part in parts {
            let text = markdown::join(&part);
            if text.trim().is_empty() {
                continue;
            }
            let lead = part
                .iter()
                .find(|piece| !piece.text.trim().is_empty())
                .unwrap_or(&part[0]);
            let (family, bold) = style_of(&lead.font);
            let x = part[0].x;
            let right = part.iter().map(|piece| piece.end).fold(x, f32::max);
            found.push(Found {
                span: Span {
                    x,
                    y: lead.y,
                    width: right - x,
                    size: part.iter().map(|piece| piece.size).fold(0.0, f32::max),
                    text,
                    family,
                    bold,
                    color: lead.color,
                    font: font_label(&lead.font),
                    scrambled: part.iter().any(|piece| piece.scrambled),
                },
                cuts: part
                    .iter()
                    .filter(|piece| piece.font_size != 0.0)
                    .map(|piece| Cut {
                        op: piece.op,
                        part: piece.part,
                        kern: -piece.advance * 1000.0 / piece.font_size,
                    })
                    .collect(),
            });
        }
    }
    (found, turned)
}

/// Si el PDF trae una firma digital: la marca del formulario o un campo de firma lleno.
fn signed(document: &Document) -> bool {
    fn deref<'a>(document: &'a Document, object: &'a Object) -> Option<&'a Object> {
        document.dereference(object).ok().map(|(_, found)| found)
    }
    let resolve = |object| deref(document, object);
    let Some(form) = document
        .catalog()
        .ok()
        .and_then(|catalog| catalog.get(b"AcroForm").ok())
        .and_then(resolve)
        .and_then(|form| form.as_dict().ok())
    else {
        return false;
    };
    let flags = form
        .get(b"SigFlags")
        .ok()
        .and_then(resolve)
        .and_then(|flags| flags.as_i64().ok())
        .unwrap_or(0);
    if flags & 1 != 0 {
        return true;
    }
    let fields = form
        .get(b"Fields")
        .ok()
        .and_then(resolve)
        .and_then(|fields| fields.as_array().ok());
    fields.is_some_and(|fields| {
        fields.iter().filter_map(resolve).any(|field| {
            field.as_dict().is_ok_and(|field| {
                field.get(b"FT").ok().and_then(|kind| kind.as_name().ok())
                    == Some(b"Sig".as_slice())
                    && field.has(b"V")
            })
        })
    })
}

fn pages_of(document: &Document) -> Vec<ObjectId> {
    document.get_pages().into_values().collect()
}

/// El texto de una página, en tramos.
pub fn page_text(bytes: &[u8], index: usize) -> Result<PageText, JobError> {
    let document = pdf::load(bytes)?;
    let page = *pages_of(&document).get(index).ok_or(JobError::Decode)?;
    let mut cache = FontCache::new();
    Ok(text_of(&document, page, &mut cache, signed(&document)))
}

/// Si alguna página tiene texto con letras disfrazadas: lo que dice el archivo no es
/// lo que se ve.
pub fn has_scrambled(bytes: &[u8]) -> bool {
    let Ok(document) = pdf::load(bytes) else {
        return false;
    };
    let mut cache = FontCache::new();
    pages_of(&document).into_iter().any(|page| {
        text_of(&document, page, &mut cache, false)
            .spans
            .iter()
            .any(|span| span.scrambled)
    })
}

/// Cuántas páginas se leen de una vez para el visor.
pub const TEXT_BATCH: usize = 16;

/// El texto de varias páginas con una sola lectura del PDF, para el visor. La que no
/// existe va vacía.
pub fn page_texts(bytes: &[u8], indexes: &[usize]) -> Result<Vec<Option<PageText>>, JobError> {
    let document = pdf::load(bytes)?;
    let pages = pages_of(&document);
    let signed = signed(&document);
    let mut cache = FontCache::new();
    Ok(indexes
        .iter()
        .take(TEXT_BATCH)
        .map(|index| {
            let page = *pages.get(*index)?;
            Some(text_of(&document, page, &mut cache, signed))
        })
        .collect())
}

fn text_of<'a>(
    document: &'a Document,
    page: ObjectId,
    cache: &mut FontCache<'a>,
    signed: bool,
) -> PageText {
    let view = View::of(document, page);
    let (found, turned) = spans_of(document, page, view, cache);
    let spans = found.into_iter().map(|found| found.span).collect();
    let (width, height) = view.size();
    PageText {
        width,
        height,
        spans,
        turned,
        signed,
    }
}

/// Cada texto borrado pasa a ser un corrimiento del mismo ancho: lo que sigue en
/// la línea queda donde estaba.
fn cut(operations: Vec<Operation>, cuts: &[Cut]) -> Vec<Operation> {
    let mut by_op: HashMap<usize, Vec<Cut>> = HashMap::new();
    for cut in cuts {
        by_op.entry(cut.op).or_default().push(*cut);
    }
    let gap = |kern: f32| Operation::new("TJ", vec![Object::Array(vec![kern.into()])]);
    let mut out = Vec::with_capacity(operations.len() + cuts.len() * 3);
    for (index, mut operation) in operations.into_iter().enumerate() {
        let Some(here) = by_op.get(&index) else {
            out.push(operation);
            continue;
        };
        let kern = here[0].kern;
        match operation.operator.as_str() {
            "TJ" => {
                if let Some(Object::Array(parts)) = operation.operands.first_mut() {
                    for cut in here {
                        if let Some(slot) = cut.part.and_then(|part| parts.get_mut(part)) {
                            *slot = cut.kern.into();
                        }
                    }
                }
                out.push(operation);
            }
            "Tj" => out.push(gap(kern)),
            "'" => {
                out.push(Operation::new("T*", vec![]));
                out.push(gap(kern));
            }
            "\"" => {
                let mut operands = operation.operands.into_iter();
                if let (Some(word), Some(char)) = (operands.next(), operands.next()) {
                    out.push(Operation::new("Tw", vec![word]));
                    out.push(Operation::new("Tc", vec![char]));
                }
                out.push(Operation::new("T*", vec![]));
                out.push(gap(kern));
            }
            _ => out.push(operation),
        }
    }
    out
}

/// Texto en Windows-1252, la codificación de las fuentes estándar. Lo que no
/// entra sale como `?`.
pub(crate) fn win_ansi(text: &str) -> Vec<u8> {
    text.chars()
        .map(|letter| match letter {
            '\t' => b' ',
            // Los controles no se escriben: lo mismo que rechaza `winAnsi.ts`.
            '\u{0}'..='\u{1f}' | '\u{7f}'..='\u{9f}' => b'?',
            ' '..='~' => letter as u8,
            '\u{a0}'..='\u{ff}' => letter as u32 as u8,
            other => {
                let mut buffer = [0; 4];
                let letter = other.encode_utf8(&mut buffer);
                let (bytes, _, failed) = encoding_rs::WINDOWS_1252.encode(letter);
                if failed || bytes.len() != 1 {
                    b'?'
                } else {
                    bytes[0]
                }
            }
        })
        .collect()
}

fn base_font(family: Family, bold: bool) -> &'static str {
    match (family, bold) {
        (Family::Sans, false) => "Helvetica",
        (Family::Sans, true) => "Helvetica-Bold",
        (Family::Serif, false) => "Times-Roman",
        (Family::Serif, true) => "Times-Bold",
        (Family::Mono, false) => "Courier",
        (Family::Mono, true) => "Courier-Bold",
    }
}

fn resource_name(family: Family, bold: bool) -> String {
    format!("Livi{}", base_font(family, bold).replace('-', ""))
}

/// Lo que dibuja los textos nuevos, derechos en la página como se ve.
fn draw(edits: &[&TextEdit], view: View) -> Vec<Operation> {
    let angle = (view.turn as f32).to_radians();
    let (sin, cos) = (angle.sin().round(), angle.cos().round());
    let mut out = Vec::new();
    for edit in edits {
        if edit.text.trim().is_empty() {
            continue;
        }
        let size = edit.size.clamp(1.0, 500.0);
        let [r, g, b] = edit.color.map(|part| part.clamp(0.0, 1.0));
        out.push(Operation::new("BT", vec![]));
        out.push(Operation::new(
            "Tf",
            vec![
                Object::Name(resource_name(edit.family, edit.bold).into_bytes()),
                size.into(),
            ],
        ));
        out.push(Operation::new("rg", vec![r.into(), g.into(), b.into()]));
        for (row, line) in edit.text.split('\n').enumerate() {
            let line = line.trim_end_matches('\r');
            if line.is_empty() {
                continue;
            }
            let (x, y) = view.to_page(edit.x, edit.y + row as f32 * size * LINE_HEIGHT);
            out.push(Operation::new(
                "Tm",
                vec![
                    cos.into(),
                    sin.into(),
                    (-sin).into(),
                    cos.into(),
                    x.into(),
                    y.into(),
                ],
            ));
            out.push(Operation::new(
                "Tj",
                vec![Object::String(
                    win_ansi(line.trim_end_matches('\r')),
                    StringFormat::Literal,
                )],
            ));
        }
        out.push(Operation::new("ET", vec![]));
    }
    out
}

/// Suma las fuentes de Livi a los recursos de la página, sin tocar los de otras.
fn add_fonts(
    document: &mut Document,
    page: ObjectId,
    fonts: &[(String, ObjectId)],
) -> Result<(), JobError> {
    let owned = |document: &Document, object: Option<Object>| match object {
        Some(Object::Reference(id)) => document.get_dictionary(id).cloned().unwrap_or_default(),
        Some(Object::Dictionary(dictionary)) => dictionary,
        _ => Dictionary::new(),
    };
    let mut resources = owned(document, pdf::inherited(document, page, b"Resources"));
    let mut list = owned(document, resources.get(b"Font").ok().cloned());
    for (name, id) in fonts {
        list.set(name.as_bytes().to_vec(), *id);
    }
    resources.set("Font", list);
    document
        .get_object_mut(page)
        .and_then(Object::as_dict_mut)
        .map_err(|_| JobError::Decode)?
        .set("Resources", resources);
    Ok(())
}

/// Las referencias del contenido de la página, en orden.
fn contents_of(document: &Document, page: ObjectId) -> Vec<Object> {
    let Ok(dictionary) = document.get_dictionary(page) else {
        return Vec::new();
    };
    match dictionary.get(b"Contents") {
        Ok(Object::Array(items)) => items.clone(),
        Ok(Object::Reference(id)) => match document.get_object(*id) {
            Ok(Object::Array(items)) => items.clone(),
            _ => vec![Object::Reference(*id)],
        },
        _ => Vec::new(),
    }
}

/// Un PDF nuevo con los textos cambiados y agregados. `total` es cuántas páginas
/// vio la pantalla: si el motor cuenta otra cosa, el PDF está roto y no se toca.
pub fn write_text(bytes: &[u8], edits: &[TextEdit], total: usize) -> Result<Vec<u8>, JobError> {
    if edits.is_empty() || edits.len() > MAX_EDITS {
        return Err(JobError::Encode);
    }
    let valid = edits.iter().all(|edit| {
        [edit.x, edit.y, edit.size].iter().all(|n| n.is_finite())
            && edit.text.chars().count() <= MAX_CHARS
    });
    if !valid {
        return Err(JobError::Encode);
    }
    let mut document = pdf::load(bytes)?;
    let pages = pages_of(&document);
    if pages.len() != total {
        return Err(JobError::Decode);
    }

    let mut by_page: BTreeMap<u32, Vec<&TextEdit>> = BTreeMap::new();
    for edit in edits {
        by_page.entry(edit.page).or_default().push(edit);
    }
    // Las fuentes son objetos compartidos: una por estilo usado en todo el PDF.
    let mut fonts: HashMap<(Family, bool), ObjectId> = HashMap::new();

    for (index, edits) in by_page {
        let page = *pages.get(index as usize).ok_or(JobError::Decode)?;
        let view = View::of(&document, page);

        let replaced: Vec<u32> = edits.iter().filter_map(|edit| edit.replaces).collect();
        let kept = if replaced.is_empty() {
            None
        } else {
            let mut cache = FontCache::new();
            let (found, _) = spans_of(&document, page, view, &mut cache);
            let mut cuts = Vec::new();
            for id in replaced {
                let span = found.get(id as usize).ok_or(JobError::Decode)?;
                cuts.extend(span.cuts.iter().copied());
            }
            let data = document
                .get_page_content_with_limit(page, PAGE_LIMIT)
                .map_err(|_| JobError::Decode)?;
            // Estricto: el permisivo descarta en silencio lo que no entiende y la
            // página nueva saldría sin eso.
            let content = Content::decode_strict(&data).map_err(|_| JobError::Decode)?;
            Some(cut(content.operations, &cuts))
        };

        let mut used = Vec::new();
        for edit in &edits {
            if edit.text.trim().is_empty() {
                continue;
            }
            let key = (edit.family, edit.bold);
            let id = *fonts.entry(key).or_insert_with(|| {
                document.add_object(dictionary! {
                    "Type" => "Font",
                    "Subtype" => "Type1",
                    "BaseFont" => base_font(key.0, key.1),
                    "Encoding" => "WinAnsiEncoding",
                })
            });
            let name = resource_name(key.0, key.1);
            if !used.iter().any(|(other, _)| *other == name) {
                used.push((name, id));
            }
        }
        add_fonts(&mut document, page, &used)?;

        let ours = draw(&edits, view);
        let encode = |operations: Vec<Operation>| {
            Content { operations }
                .encode()
                .map_err(|_| JobError::Encode)
        };
        let contents: Vec<Object> = match kept {
            // La página se reescribe entera, aislada de lo nuevo.
            Some(operations) => {
                let mut all = Vec::with_capacity(operations.len() + ours.len() + 2);
                all.push(Operation::new("q", vec![]));
                all.extend(operations);
                all.push(Operation::new("Q", vec![]));
                all.extend(ours);
                let stream = Stream::new(Dictionary::new(), encode(all)?);
                vec![document.add_object(stream).into()]
            }
            // Solo se suma: el contenido original queda como estaba, entre q y Q.
            None => {
                let open = Stream::new(Dictionary::new(), b"q".to_vec());
                let mut close = vec![Operation::new("Q", vec![])];
                close.extend(ours);
                let close = Stream::new(Dictionary::new(), encode(close)?);
                let mut all = vec![document.add_object(open).into()];
                all.extend(contents_of(&document, page));
                all.push(document.add_object(close).into());
                all
            }
        };
        document
            .get_object_mut(page)
            .and_then(Object::as_dict_mut)
            .map_err(|_| JobError::Decode)?
            .set("Contents", contents);
    }
    pdf::save(document)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// PDF de una página con estas operaciones, en Helvetica (F1) de 12.
    fn one_page(operations: Vec<Operation>, rotate: i64) -> Vec<u8> {
        let mut document = Document::with_version("1.7");
        let pages_id = document.new_object_id();
        let font = document.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
            "Encoding" => "WinAnsiEncoding",
        });
        let bold = document.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica-Bold",
            "Encoding" => "WinAnsiEncoding",
        });
        let content = Content { operations }.encode().unwrap();
        let stream = document.add_object(Stream::new(dictionary! {}, content));
        let page = document.add_object(dictionary! {
            "Type" => "Page", "Parent" => pages_id, "Contents" => stream,
            "Resources" => dictionary! { "Font" => dictionary! { "F1" => font, "F2" => bold } },
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            "Rotate" => rotate,
        });
        document.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages", "Kids" => vec![page.into()], "Count" => 1,
            }),
        );
        let catalog = document.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        document.trailer.set("Root", catalog);
        let mut out = Vec::new();
        document.save_to(&mut out).unwrap();
        out
    }

    fn text_at(x: i64, y: i64, show: Operation) -> Vec<Operation> {
        vec![
            Operation::new("BT", vec![]),
            Operation::new("Tf", vec!["F1".into(), 12.into()]),
            Operation::new("Td", vec![x.into(), y.into()]),
            show,
            Operation::new("ET", vec![]),
        ]
    }

    fn tj(text: &str) -> Operation {
        Operation::new("Tj", vec![Object::string_literal(text)])
    }

    fn all_text(bytes: &[u8]) -> String {
        let document = Document::load_mem(bytes).unwrap();
        document.extract_text(&[1]).unwrap()
    }

    fn edit(text: &str, x: f32, y: f32, replaces: Option<u32>) -> TextEdit {
        TextEdit {
            page: 0,
            x,
            y,
            size: 12.0,
            text: text.to_owned(),
            family: Family::Sans,
            bold: false,
            color: [0.0; 3],
            replaces,
        }
    }

    #[test]
    fn the_view_goes_and_comes_back_on_every_turn() {
        for turn in [0, 90, 180, 270] {
            let view = View {
                x0: 10.0,
                y0: 20.0,
                x1: 622.0,
                y1: 812.0,
                turn,
            };
            let (x, y) = view.to_display(100.0, 700.0);
            let (back_x, back_y) = view.to_page(x, y);
            assert!(
                (back_x - 100.0).abs() < 0.01 && (back_y - 700.0).abs() < 0.01,
                "{turn}"
            );
        }
        let turned = View {
            x0: 0.0,
            y0: 0.0,
            x1: 612.0,
            y1: 792.0,
            turn: 90,
        };
        assert_eq!(turned.size(), (792.0, 612.0));
        // Arriba a la izquierda del papel pasa a arriba a la derecha de la pantalla.
        assert_eq!(turned.to_display(0.0, 792.0), (792.0, 0.0));
    }

    #[test]
    fn finds_lines_where_they_are_seen() {
        let mut operations = text_at(72, 720, tj("Hola mundo"));
        operations.extend(text_at(72, 700, tj("Segunda")));
        let page = page_text(&one_page(operations, 0), 0).unwrap();
        assert_eq!((page.width, page.height), (612.0, 792.0));
        let texts: Vec<&str> = page.spans.iter().map(|span| span.text.as_str()).collect();
        assert_eq!(texts, ["Hola mundo", "Segunda"]);
        let first = &page.spans[0];
        assert_eq!((first.x, first.y, first.size), (72.0, 72.0, 12.0));
        assert!(first.width > 50.0 && first.width < 70.0, "{}", first.width);
        assert_eq!((first.family, first.bold), (Family::Sans, false));
    }

    #[test]
    fn counts_turned_text_it_cannot_change() {
        let mut operations = text_at(72, 720, tj("Derecho"));
        operations.extend([
            Operation::new("BT", vec![]),
            Operation::new("Tf", vec!["F1".into(), 12.into()]),
            Operation::new(
                "Tm",
                vec![
                    0.into(),
                    1.into(),
                    (-1).into(),
                    0.into(),
                    40.into(),
                    400.into(),
                ],
            ),
            tj("Al costado"),
            Operation::new("ET", vec![]),
        ]);
        let page = page_text(&one_page(operations, 0), 0).unwrap();
        assert_eq!(page.spans.len(), 1);
        assert_eq!(page.turned, 1);
        assert!(!page.signed);
    }

    #[test]
    fn knows_a_signed_pdf() {
        let bytes = one_page(text_at(72, 720, tj("Firmado")), 0);
        let mut document = Document::load_mem(&bytes).unwrap();
        let root = document
            .trailer
            .get(b"Root")
            .unwrap()
            .as_reference()
            .unwrap();
        let form = document.add_object(dictionary! { "Fields" => vec![], "SigFlags" => 3 });
        document
            .get_dictionary_mut(root)
            .unwrap()
            .set("AcroForm", form);
        let mut out = Vec::new();
        document.save_to(&mut out).unwrap();
        assert!(page_text(&out, 0).unwrap().signed);
    }

    #[test]
    fn a_wide_gap_splits_a_label_from_its_value() {
        let show = Operation::new(
            "TJ",
            vec![Object::Array(vec![
                Object::string_literal("Nombre:"),
                (-3000).into(),
                Object::string_literal("Ana"),
            ])],
        );
        let bytes = one_page(text_at(72, 720, show), 0);
        let before = page_text(&bytes, 0).unwrap();
        let texts: Vec<&str> = before.spans.iter().map(|span| span.text.as_str()).collect();
        assert_eq!(texts, ["Nombre:", "Ana"]);

        // Cambiar el rótulo no mueve el valor.
        let out = write_text(&bytes, &[edit("Apellido:", 72.0, 72.0, Some(0))], 1).unwrap();
        let after = page_text(&out, 0).unwrap();
        let ana = after.spans.iter().find(|span| span.text == "Ana").unwrap();
        assert!((ana.x - before.spans[1].x).abs() < 0.01);
        let text = all_text(&out);
        assert!(
            text.contains("Apellido:") && !text.contains("Nombre"),
            "{text}"
        );
    }

    #[test]
    fn replaced_text_leaves_the_file() {
        let bytes = one_page(text_at(72, 720, tj("Total: 1500")), 0);
        let out = write_text(&bytes, &[edit("Total: 2500", 72.0, 72.0, Some(0))], 1).unwrap();
        let text = all_text(&out);
        assert!(text.contains("2500") && !text.contains("1500"), "{text}");
    }

    #[test]
    fn refuses_a_page_it_cannot_read_whole_instead_of_cutting_it() {
        // lopdf permisivo leería hasta `<zz>` y la página nueva saldría sin la línea
        // ni "Chau": mejor no guardar que perder contenido en silencio.
        let mut document = Document::load_mem(&one_page(text_at(72, 720, tj("Hola")), 0)).unwrap();
        let raw = b"BT /F1 12 Tf 72 720 Td (Hola) Tj ET <zz> Tj 0 0 m 100 100 l S BT /F1 12 Tf 72 700 Td (Chau) Tj ET";
        let page = *document.get_pages().get(&1).unwrap();
        let stream = document
            .get_dictionary(page)
            .unwrap()
            .get(b"Contents")
            .unwrap()
            .as_reference()
            .unwrap();
        document
            .get_object_mut(stream)
            .unwrap()
            .as_stream_mut()
            .unwrap()
            .set_plain_content(raw.to_vec());
        let mut bytes = Vec::new();
        document.save_to(&mut bytes).unwrap();
        assert!(write_text(&bytes, &[edit("Adiós", 72.0, 720.0, Some(0))], 1).is_err());
    }

    #[test]
    fn control_characters_never_reach_the_pdf() {
        assert_eq!(
            win_ansi("a\u{1}b\u{7f}c\u{9d}"),
            [b'a', b'?', b'b', b'?', b'c', b'?']
        );
    }

    #[test]
    fn an_empty_replacement_only_deletes() {
        let mut operations = text_at(72, 720, tj("Borrador"));
        operations.extend(text_at(72, 700, tj("Queda")));
        let out = write_text(&one_page(operations, 0), &[edit("", 0.0, 0.0, Some(0))], 1).unwrap();
        let texts: Vec<String> = page_text(&out, 0)
            .unwrap()
            .spans
            .into_iter()
            .map(|span| span.text)
            .collect();
        assert_eq!(texts, ["Queda"]);
    }

    #[test]
    fn new_text_lands_where_it_was_put_even_on_a_turned_page() {
        for turn in [0, 90, 180, 270] {
            let bytes = one_page(text_at(72, 720, tj("Original")), turn);
            let out = write_text(&bytes, &[edit("Firma ñandú", 100.0, 200.0, None)], 1).unwrap();
            let page = page_text(&out, 0).unwrap();
            let added = page
                .spans
                .iter()
                .find(|span| span.text == "Firma ñandú")
                .unwrap_or_else(|| panic!("sin texto nuevo con giro {turn}: {:?}", page.spans));
            assert!(
                (added.x - 100.0).abs() < 0.01 && (added.y - 200.0).abs() < 0.01,
                "{turn}"
            );
            // El texto de antes, girado con el papel, sigue en el archivo.
            assert!(all_text(&out).contains("Original"));
        }
    }

    #[test]
    fn several_lines_go_one_under_the_other() {
        let bytes = one_page(text_at(72, 720, tj("x")), 0);
        let out = write_text(&bytes, &[edit("Uno\nDos", 100.0, 100.0, None)], 1).unwrap();
        let page = page_text(&out, 0).unwrap();
        let dos = page.spans.iter().find(|span| span.text == "Dos").unwrap();
        assert!((dos.y - (100.0 + 12.0 * LINE_HEIGHT)).abs() < 0.01);
    }

    #[test]
    fn refuses_a_span_that_is_not_there_or_a_wrong_page_count() {
        let bytes = one_page(text_at(72, 720, tj("Hola")), 0);
        assert!(write_text(&bytes, &[edit("x", 0.0, 0.0, Some(5))], 1).is_err());
        assert!(write_text(&bytes, &[edit("x", 0.0, 0.0, None)], 2).is_err());
        assert!(write_text(&bytes, &[], 1).is_err());
    }

    #[test]
    fn spanish_letters_fit_the_standard_fonts() {
        assert_eq!(win_ansi("ñÁ€“x”"), [0xF1, 0xC1, 0x80, 0x93, b'x', 0x94]);
        assert_eq!(win_ansi("→"), [b'?']);
    }

    #[test]
    fn a_bold_label_and_its_value_are_two_spans() {
        let bold = vec![
            Operation::new("BT", vec![]),
            Operation::new("Tf", vec!["F2".into(), 12.into()]),
            Operation::new("Td", vec![72.into(), 720.into()]),
            tj("Fecha: "),
            Operation::new("Tf", vec!["F1".into(), 12.into()]),
            tj("12 de mayo"),
            Operation::new("ET", vec![]),
        ];
        let bytes = one_page(bold, 0);
        let texts: Vec<String> = page_text(&bytes, 0)
            .unwrap()
            .spans
            .into_iter()
            .map(|span| format!("{}:{}", span.text, span.bold))
            .collect();
        assert_eq!(texts, ["Fecha::true", "12 de mayo:false"]);
    }

    #[test]
    fn reads_several_pages_at_once_and_skips_the_missing_one() {
        let bytes = one_page(text_at(72, 720, tj("Hola")), 0);
        let pages = page_texts(&bytes, &[0, 5]).unwrap();
        assert_eq!(pages.len(), 2);
        assert_eq!(pages[0].as_ref().unwrap().spans[0].text, "Hola");
        assert!(pages[1].is_none());
    }

    #[test]
    fn names_fonts_like_people_do() {
        assert_eq!(
            font_label("ABCDEF+TimesNewRomanPS-BoldMT"),
            "Times New Roman"
        );
        assert_eq!(font_label("Calibri,Bold"), "Calibri");
        assert_eq!(font_label("ArialMT"), "Arial");
    }

    #[test]
    fn guesses_the_style_from_the_font_name() {
        assert_eq!(style_of("ABCDEF+Arial-BoldMT"), (Family::Sans, true));
        assert_eq!(style_of("TimesNewRomanPSMT"), (Family::Serif, false));
        assert_eq!(style_of("CourierNew"), (Family::Mono, false));
        assert_eq!(style_of("NotoSans-Regular"), (Family::Sans, false));
    }
}
