//! Texto a Markdown. Del PDF se toma el texto con su posición y tamaño: el tamaño
//! decide los títulos y la distancia entre líneas, los párrafos. Las tablas y las
//! columnas salen como texto corrido; un PDF escaneado no tiene texto que leer.

use std::collections::{BTreeMap, HashMap};
use std::rc::Rc;

use lopdf::content::Content;
use lopdf::{Document, Encoding, Object};

use crate::jobs::JobError;

/// Tope de contenido descomprimido por página, contra archivos armados para colgar la app.
pub(crate) const PAGE_LIMIT: usize = 64 * 1024 * 1024;

/// Tope de anchos por fuente: un PDF armado para eso no puede llenar la memoria.
const MAX_WIDTHS: usize = 65_536;

#[derive(Clone, Copy)]
struct Matrix([f32; 6]);

impl Matrix {
    const IDENTITY: Matrix = Matrix([1.0, 0.0, 0.0, 1.0, 0.0, 0.0]);

    fn times(self, other: Matrix) -> Matrix {
        let [a, b, c, d, e, f] = self.0;
        let [a2, b2, c2, d2, e2, f2] = other.0;
        Matrix([
            a * a2 + b * c2,
            a * b2 + b * d2,
            c * a2 + d * c2,
            c * b2 + d * d2,
            e * a2 + f * c2 + e2,
            e * b2 + f * d2 + f2,
        ])
    }

    fn translate(tx: f32, ty: f32) -> Matrix {
        Matrix([1.0, 0.0, 0.0, 1.0, tx, ty])
    }

    fn scale(self) -> f32 {
        let [a, b, c, d, ..] = self.0;
        ((a * d - b * c).abs()).sqrt()
    }
}

/// Un pedazo de texto en la página, ya decodificado, con dónde empieza y termina.
#[derive(Clone)]
pub(crate) struct Piece {
    pub(crate) x: f32,
    pub(crate) end: f32,
    pub(crate) y: f32,
    pub(crate) size: f32,
    pub(crate) text: String,
    /// La matriz donde empieza, en el espacio de la página: dice para dónde corre.
    pub(crate) start: [f32; 6],
    pub(crate) end_y: f32,
    /// La operación que lo dibuja y, dentro de un `TJ`, cuál de sus textos.
    pub(crate) op: usize,
    pub(crate) part: Option<usize>,
    /// Lo que corre el texto, sin la escala horizontal, y el cuerpo de la fuente.
    pub(crate) advance: f32,
    pub(crate) font_size: f32,
    pub(crate) font: Rc<str>,
    /// El color de relleno, en RGB de 0 a 1.
    pub(crate) color: [f32; 3],
    /// Texto que no se ve (el que dejan los programas de OCR sobre un escaneo).
    pub(crate) invisible: bool,
    /// La fuente disfraza sus letras: lo leído no es lo que se ve.
    pub(crate) scrambled: bool,
}

/// Una línea de la página, de arriba hacia abajo.
#[derive(Debug, Clone)]
struct Line {
    y: f32,
    size: f32,
    text: String,
}

fn number(object: &Object) -> f32 {
    object.as_float().unwrap_or(0.0)
}

fn numbers<const N: usize>(operands: &[Object]) -> Option<[f32; N]> {
    if operands.len() < N {
        return None;
    }
    let mut out = [0.0; N];
    for (slot, operand) in out.iter_mut().zip(operands) {
        *slot = number(operand);
    }
    Some(out)
}

/// Lo que hace falta de una fuente para leer y medir su texto.
pub(crate) struct Font<'a> {
    name: Rc<str>,
    encoding: Option<Encoding<'a>>,
    /// Las fuentes compuestas (Type0) usan dos bytes por letra.
    wide: bool,
    widths: HashMap<u32, f32>,
    fallback: f32,
    scrambled: bool,
}

impl Font<'_> {
    fn advance(&self, bytes: &[u8], size: f32, char_space: f32, word_space: f32) -> f32 {
        let step = if self.wide { 2 } else { 1 };
        bytes
            .chunks(step)
            .map(|chunk| {
                let code = chunk.iter().fold(0u32, |acc, b| acc << 8 | u32::from(*b));
                let width = self.widths.get(&code).copied().unwrap_or(self.fallback);
                // El espacio de palabra solo se aplica al byte 32 de las fuentes simples.
                let word = if !self.wide && code == 32 {
                    word_space
                } else {
                    0.0
                };
                width / 1000.0 * size + char_space + word
            })
            .sum()
    }

    fn decode(&self, bytes: &[u8]) -> String {
        let decode = |chunk: &[u8]| match &self.encoding {
            Some(encoding) => Document::decode_text(encoding, chunk).unwrap_or_default(),
            None => String::from_utf8_lossy(chunk).into_owned(),
        };
        if !self.wide {
            return decode(bytes);
        }
        // Letra por letra: algunas fuentes recortadas no traducen el espacio, pero
        // su ancho lo delata.
        let mut out = String::new();
        for chunk in bytes.chunks(2) {
            let value = decode(chunk);
            let code = chunk.iter().fold(0u32, |acc, b| acc << 8 | u32::from(*b));
            let width = self.widths.get(&code).copied().unwrap_or(self.fallback);
            if value.is_empty() && width >= 150.0 {
                out.push(' ');
            } else {
                out.push_str(&value);
            }
        }
        out
    }
}

fn resolve<'a>(document: &'a Document, object: &'a Object) -> &'a Object {
    match object {
        Object::Reference(id) => document.get_object(*id).unwrap_or(object),
        other => other,
    }
}

fn font_of<'a>(document: &'a Document, font: &'a lopdf::Dictionary) -> Font<'a> {
    let encoding = font.get_font_encoding_with_limit(document, PAGE_LIMIT).ok();
    let wide = font.get(b"Subtype").and_then(Object::as_name).ok() == Some(b"Type0");
    let mut widths = HashMap::new();
    let mut fallback = 500.0;

    if wide {
        let descendant = font
            .get(b"DescendantFonts")
            .map(|o| resolve(document, o))
            .and_then(Object::as_array)
            .ok()
            .and_then(|list| list.first())
            .map(|o| resolve(document, o))
            .and_then(|o| o.as_dict().ok());
        if let Some(descendant) = descendant {
            fallback = descendant.get(b"DW").map(number).unwrap_or(1000.0);
            let list = descendant
                .get(b"W")
                .map(|o| resolve(document, o))
                .and_then(Object::as_array)
                .map(|v| v.as_slice())
                .unwrap_or_default();
            // [primero [ancho ancho ...]] o [primero último ancho].
            let mut index = 0;
            while index + 1 < list.len() {
                let first = number(resolve(document, &list[index])) as u32;
                if widths.len() >= MAX_WIDTHS {
                    break;
                }
                match resolve(document, &list[index + 1]) {
                    Object::Array(run) => {
                        for (offset, width) in run.iter().take(MAX_WIDTHS).enumerate() {
                            let code = first.saturating_add(offset as u32);
                            widths.insert(code, number(resolve(document, width)));
                        }
                        index += 2;
                    }
                    last if index + 2 < list.len() => {
                        let width = number(resolve(document, &list[index + 2]));
                        let last =
                            (number(last) as u32).min(first.saturating_add(MAX_WIDTHS as u32));
                        for code in first..=last {
                            widths.insert(code, width);
                        }
                        index += 3;
                    }
                    _ => break,
                }
            }
        }
    } else {
        // Las Type3 miden en sus propias unidades; se pasan a milésimas de cuerpo.
        let scale = font
            .get(b"FontMatrix")
            .and_then(Object::as_array)
            .ok()
            .and_then(|m| m.first())
            .map(|a| number(resolve(document, a)).abs() * 1000.0)
            .filter(|s| *s > 0.0)
            .unwrap_or(1.0);
        let first = font.get(b"FirstChar").map(number).unwrap_or(0.0) as u32;
        if let Ok(list) = font
            .get(b"Widths")
            .map(|o| resolve(document, o))
            .and_then(Object::as_array)
        {
            for (offset, width) in list.iter().take(MAX_WIDTHS).enumerate() {
                widths.insert(
                    first.saturating_add(offset as u32),
                    number(resolve(document, width)) * scale,
                );
            }
        }
    }
    let name = font
        .get(b"BaseFont")
        .and_then(Object::as_name)
        .map(|name| String::from_utf8_lossy(name).into_owned())
        .unwrap_or_default();
    Font {
        name: name.into(),
        encoding,
        wide,
        widths,
        fallback,
        scrambled: scrambled(document, font),
    }
}

const DIGITS: [&str; 10] = [
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
];

/// Algunas fuentes (facturas, resúmenes de bancos y servicios) cambian a propósito qué
/// letra es cada código y no traen la tabla para traducirlo: el "0" se llama "ª". Lo
/// que se lee del archivo no es lo que se ve.
fn scrambled(document: &Document, font: &lopdf::Dictionary) -> bool {
    if font.has(b"ToUnicode") {
        return false;
    }
    let Some(differences) = font
        .get(b"Encoding")
        .map(|o| resolve(document, o))
        .and_then(Object::as_dict)
        .ok()
        .and_then(|encoding| encoding.get(b"Differences").ok())
        .map(|o| resolve(document, o))
        .and_then(|o| o.as_array().ok())
    else {
        return false;
    };
    let mut code = 0u32;
    let mut renamed = 0;
    for item in differences {
        match resolve(document, item) {
            Object::Integer(next) => code = *next as u32,
            Object::Name(name) => {
                if let Some(letter) = char::from_u32(code).filter(char::is_ascii_alphanumeric) {
                    let plain = match letter.to_digit(10) {
                        Some(digit) => DIGITS[digit as usize].as_bytes() == name.as_slice(),
                        None => letter.to_string().as_bytes() == name.as_slice(),
                    };
                    if !plain {
                        renamed += 1;
                    }
                }
                code += 1;
            }
            _ => {}
        }
    }
    renamed >= 8
}

/// Fuentes ya leídas, por su diccionario: las comparten muchas páginas.
pub(crate) type FontCache<'a> = HashMap<*const lopdf::Dictionary, Rc<Font<'a>>>;

/// Lo que guarda `q` y repone `Q`, de lo que importa para leer el texto.
#[derive(Clone, Copy)]
struct State {
    ctm: Matrix,
    color: [f32; 3],
    render: i64,
    /// El espacio de color de relleno se lee como gris, RGB o CMYK. Con otro (tinta
    /// plana, indexado, Lab) un número suelto no es un gris: el texto va en negro.
    device_fill: bool,
}

/// Un color de relleno en RGB: gris, RGB o CMYK según cuántos números trae.
fn fill_color(operands: &[Object]) -> Option<[f32; 3]> {
    let values: Vec<f32> = operands.iter().filter_map(|o| o.as_float().ok()).collect();
    let clamp = |value: f32| value.clamp(0.0, 1.0);
    match values.as_slice() {
        [gray] => Some([clamp(*gray); 3]),
        [r, g, b] => Some([clamp(*r), clamp(*g), clamp(*b)]),
        [c, m, y, k] => {
            let ink = |part: f32| clamp((1.0 - clamp(part)) * (1.0 - clamp(*k)));
            Some([ink(*c), ink(*m), ink(*y)])
        }
        _ => None,
    }
}

/// Lo que dibuja un texto, para guardarlo como `Piece`.
struct Shown<'b> {
    bytes: &'b [u8],
    op: usize,
    part: Option<usize>,
}

pub(crate) fn page_pieces<'a>(
    document: &'a Document,
    page: lopdf::ObjectId,
    cache: &mut FontCache<'a>,
) -> Vec<Piece> {
    let fonts: BTreeMap<Vec<u8>, Rc<Font>> = document
        .get_page_fonts(page)
        .unwrap_or_default()
        .into_iter()
        .map(|(name, font)| {
            let key = font as *const lopdf::Dictionary;
            let read = cache
                .entry(key)
                .or_insert_with(|| Rc::new(font_of(document, font)))
                .clone();
            (name, read)
        })
        .collect();
    let Ok(data) = document.get_page_content_with_limit(page, PAGE_LIMIT) else {
        return Vec::new();
    };
    let Ok(content) = Content::decode(&data) else {
        return Vec::new();
    };

    let mut pieces = Vec::new();
    let mut state = State {
        ctm: Matrix::IDENTITY,
        color: [0.0; 3],
        render: 0,
        device_fill: true,
    };
    let mut stack = Vec::new();
    let mut text = Matrix::IDENTITY;
    let mut line = Matrix::IDENTITY;
    let mut leading = 0.0;
    let mut font_size = 0.0;
    let mut char_space = 0.0;
    let mut word_space = 0.0;
    let mut horizontal = 1.0;
    let mut font: Option<&Font> = None;

    // Muestra un texto: lo guarda con su lugar y corre la posición lo que ocupa.
    let mut show = |shown: Shown,
                    text: &mut Matrix,
                    state: State,
                    font: Option<&Font>,
                    size: f32,
                    spacing: (f32, f32, f32)| {
        let (char_space, word_space, horizontal) = spacing;
        let Some(font) = font else { return };
        let ctm = state.ctm;
        let start = text.times(ctm);
        let raw = font.advance(shown.bytes, size, char_space, word_space);
        *text = Matrix::translate(raw * horizontal, 0.0).times(*text);
        let end = text.times(ctm);
        let mut value = font.decode(shown.bytes);
        if value.trim().is_empty() {
            // Una letra sin texto pero con ancho es un espacio dibujado.
            if (end.0[4] - start.0[4]).abs() <= size * start.scale() * 0.15 {
                return;
            }
            value = " ".to_owned();
        }
        pieces.push(Piece {
            x: start.0[4],
            end: end.0[4],
            y: start.0[5],
            size: (size * start.scale()).abs(),
            text: value,
            start: start.0,
            end_y: end.0[5],
            op: shown.op,
            part: shown.part,
            advance: raw,
            font_size: size,
            font: font.name.clone(),
            color: state.color,
            invisible: state.render == 3 || state.render == 7,
            scrambled: font.scrambled,
        });
    };

    for (op, operation) in content.operations.iter().enumerate() {
        let operands = &operation.operands;
        let spacing = (char_space, word_space, horizontal);
        match operation.operator.as_str() {
            "q" => stack.push(state),
            "Q" => {
                state = stack.pop().unwrap_or(State {
                    ctm: Matrix::IDENTITY,
                    color: [0.0; 3],
                    render: 0,
                    device_fill: true,
                })
            }
            "cm" => {
                if let Some(m) = numbers::<6>(operands) {
                    state.ctm = Matrix(m).times(state.ctm);
                }
            }
            "g" | "rg" | "k" => {
                state.device_fill = true;
                if let Some(color) = fill_color(operands) {
                    state.color = color;
                }
            }
            "cs" => {
                let space = operands
                    .first()
                    .and_then(|o| o.as_name().ok())
                    .unwrap_or(b"");
                state.device_fill = matches!(
                    space,
                    b"DeviceGray" | b"DeviceRGB" | b"DeviceCMYK" | b"G" | b"RGB" | b"CMYK"
                );
            }
            "sc" | "scn" => {
                let color = if state.device_fill {
                    fill_color(operands)
                } else {
                    Some([0.0; 3])
                };
                if let Some(color) = color {
                    state.color = color;
                }
            }
            "Tr" => state.render = operands.first().and_then(|o| o.as_i64().ok()).unwrap_or(0),
            "BT" => {
                text = Matrix::IDENTITY;
                line = Matrix::IDENTITY;
            }
            "Tf" => {
                font = operands
                    .first()
                    .and_then(|name| name.as_name().ok())
                    .and_then(|name| fonts.get(name))
                    .map(Rc::as_ref);
                font_size = operands.get(1).map(number).unwrap_or(0.0);
            }
            "Tc" => char_space = operands.first().map(number).unwrap_or(0.0),
            "Tw" => word_space = operands.first().map(number).unwrap_or(0.0),
            "Tz" => horizontal = operands.first().map(number).unwrap_or(100.0) / 100.0,
            "TL" => leading = operands.first().map(number).unwrap_or(0.0),
            "Tm" => {
                if let Some(m) = numbers::<6>(operands) {
                    text = Matrix(m);
                    line = text;
                }
            }
            "Td" | "TD" => {
                if let Some([tx, ty]) = numbers::<2>(operands) {
                    if operation.operator == "TD" {
                        leading = -ty;
                    }
                    line = Matrix::translate(tx, ty).times(line);
                    text = line;
                }
            }
            "T*" => {
                line = Matrix::translate(0.0, -leading).times(line);
                text = line;
            }
            "Tj" | "'" | "\"" => {
                if operation.operator != "Tj" {
                    line = Matrix::translate(0.0, -leading).times(line);
                    text = line;
                }
                if let Some(Object::String(bytes, _)) = operands.last() {
                    let shown = Shown {
                        bytes,
                        op,
                        part: None,
                    };
                    show(shown, &mut text, state, font, font_size, spacing);
                }
            }
            "TJ" => {
                if let Some(Object::Array(parts)) = operands.first() {
                    for (index, part) in parts.iter().enumerate() {
                        match part {
                            Object::String(bytes, _) => {
                                let shown = Shown {
                                    bytes,
                                    op,
                                    part: Some(index),
                                };
                                show(shown, &mut text, state, font, font_size, spacing);
                            }
                            other => {
                                let shift = -number(other) / 1000.0 * font_size * horizontal;
                                text = Matrix::translate(shift, 0.0).times(text);
                            }
                        }
                    }
                }
            }
            _ => {}
        }
    }
    pieces
}

/// Une los pedazos de un tramo de línea, con espacio donde hay hueco.
pub(crate) fn join(pieces: &[Piece]) -> String {
    let mut text = String::new();
    let mut end = f32::MIN;
    for piece in pieces {
        // Un hueco de más de un quinto del cuerpo es un espacio entre palabras.
        if !text.is_empty() && piece.x - end > piece.size * 0.18 && !text.ends_with(' ') {
            text.push(' ');
        }
        text.push_str(&piece.text);
        end = end.max(piece.end);
    }
    collapse(&text)
}

/// Junta los pedazos que comparten altura en líneas, de arriba hacia abajo. Si la
/// página está en dos columnas, primero va la izquierda y después la derecha.
fn lines_of(mut pieces: Vec<Piece>) -> Vec<Line> {
    pieces.sort_by(|a, b| b.y.total_cmp(&a.y).then(a.x.total_cmp(&b.x)));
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

    // Cada fila partida en tramos donde hay un hueco grande.
    let rows: Vec<(f32, f32, Vec<Vec<Piece>>)> = rows
        .into_iter()
        .map(|(y, size, mut row)| {
            row.sort_by(|a, b| a.x.total_cmp(&b.x));
            let mut parts: Vec<Vec<Piece>> = Vec::new();
            let mut end = f32::MIN;
            for piece in row {
                let wide_gap = piece.x - end > size * 1.5;
                end = end.max(piece.end);
                match parts.last_mut() {
                    Some(part) if !wide_gap => part.push(piece),
                    _ => parts.push(vec![piece]),
                }
            }
            (y, size, parts)
        })
        .collect();

    let split = column_split(&rows);
    let line = |y: f32, size: f32, pieces: &[Piece]| Line {
        y,
        size,
        text: join(pieces),
    };
    let mut left = Vec::new();
    let mut right = Vec::new();
    for (y, size, parts) in &rows {
        match split {
            Some(x) => {
                for part in parts {
                    let target = if part[0].x >= x - size {
                        &mut right
                    } else {
                        &mut left
                    };
                    target.push(line(*y, *size, part));
                }
            }
            None => {
                let all: Vec<&Piece> = parts.iter().flatten().collect();
                let texts: Vec<String> = parts.iter().map(|part| join(part)).collect();
                let size = all.iter().map(|p| p.size).fold(*size, f32::max);
                left.push(Line {
                    y: *y,
                    size,
                    text: texts.join(" "),
                });
            }
        }
    }
    left.extend(right);
    left.retain(|line| !line.text.is_empty());
    left
}

/// Dónde empieza la segunda columna, si la página tiene dos.
fn column_split(rows: &[(f32, f32, Vec<Vec<Piece>>)]) -> Option<f32> {
    let starts: Vec<(f32, f32)> = rows
        .iter()
        .filter(|(_, _, parts)| parts.len() == 2)
        .map(|(_, size, parts)| (parts[1][0].x, *size))
        .collect();
    if starts.len() < 3 || starts.len() * 10 < rows.len() * 4 {
        return None;
    }
    // Columnas de texto, no celdas de tabla: los renglones de la izquierda son largos.
    let mut lengths: Vec<usize> = rows
        .iter()
        .filter(|(_, _, parts)| parts.len() == 2)
        .map(|(_, _, parts)| parts[0].iter().map(|p| p.text.chars().count()).sum())
        .collect();
    lengths.sort_unstable();
    if lengths[lengths.len() / 2] < 20 {
        return None;
    }
    let mut xs: Vec<f32> = starts.iter().map(|(x, _)| *x).collect();
    xs.sort_by(f32::total_cmp);
    let middle = xs[xs.len() / 2];
    let aligned = starts
        .iter()
        .filter(|(x, size)| (x - middle).abs() <= size * 2.0)
        .count();
    (aligned * 10 >= starts.len() * 7).then_some(middle)
}
fn collapse(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Texto sin números, para reconocer encabezados y pies que se repiten.
fn shape(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_ascii_digit())
        .collect::<String>()
        .trim()
        .to_owned()
}

fn bullet(text: &str) -> Option<&str> {
    for mark in ['•', '●', '▪', '◦', '–', '-', '*', '·'] {
        if let Some(rest) = text.strip_prefix(mark)
            && (rest.starts_with(' ') || mark != '-')
        {
            return Some(rest.trim_start());
        }
    }
    None
}

fn round(size: f32) -> i32 {
    (size * 2.0).round() as i32
}

/// Arma el Markdown a partir de las líneas de cada página.
fn assemble(pages: Vec<Vec<Line>>) -> String {
    // Encabezados y pies: solo se mira la primera y la última línea de cada página.
    let edge = |index: usize, count: usize| index == 0 || index + 1 == count;
    // Lo que aparece igual en más de la mitad de las páginas es encabezado o pie.
    let mut repeated: HashMap<String, usize> = HashMap::new();
    if pages.len() >= 3 {
        for page in &pages {
            let mut seen = std::collections::HashSet::new();
            for (index, line) in page.iter().enumerate() {
                let key = shape(&line.text);
                if edge(index, page.len()) && seen.insert(key.clone()) {
                    *repeated.entry(key).or_default() += 1;
                }
            }
        }
    }
    let threshold = pages.len() / 2;
    let lines: Vec<Vec<Line>> = pages
        .into_iter()
        .map(|page| {
            let count = page.len();
            page.into_iter()
                .enumerate()
                .filter(|(index, line)| {
                    if !edge(*index, count) {
                        return true;
                    }
                    // Un número suelto en el borde es el número de página.
                    let key = shape(&line.text);
                    !key.is_empty() && repeated.get(&key).copied().unwrap_or(0) <= threshold
                })
                .map(|(_, line)| line)
                .collect()
        })
        .collect();

    // El cuerpo es el tamaño con más letras; lo más grande, títulos.
    let mut weight: HashMap<i32, usize> = HashMap::new();
    for line in lines.iter().flatten() {
        *weight.entry(round(line.size)).or_default() += line.text.chars().count();
    }
    let Some(body) = weight
        .iter()
        .max_by_key(|(_, count)| **count)
        .map(|(size, _)| *size)
    else {
        return String::new();
    };
    let mut bigger: Vec<i32> = weight
        .keys()
        .copied()
        .filter(|size| *size as f32 >= body as f32 * 1.15)
        .collect();
    bigger.sort_unstable_by(|a, b| b.cmp(a));
    bigger.truncate(3);
    let level = |size: f32| bigger.iter().position(|s| *s == round(size)).map(|i| i + 1);

    let mut blocks: Vec<String> = Vec::new();
    for page in lines {
        let mut previous: Option<&Line> = None;
        for line in &page {
            let heading = level(line.size).filter(|_| line.text.chars().count() <= 120);
            let joined = previous.is_some_and(|before| {
                round(before.size) == round(line.size)
                    && level(before.size).is_none()
                    && (before.y - line.y) <= line.size * 1.8
                    && bullet(&line.text).is_none()
            });
            match heading {
                Some(depth) => {
                    // Un título partido en dos líneas sigue siendo uno.
                    let hashes = "#".repeat(depth);
                    match (previous, blocks.last_mut()) {
                        (Some(before), Some(last))
                            if level(before.size) == Some(depth)
                                && last.starts_with(&format!("{hashes} "))
                                && (before.y - line.y) <= line.size * 1.6 =>
                        {
                            last.push(' ');
                            last.push_str(&line.text);
                        }
                        _ => blocks.push(format!("{hashes} {}", line.text)),
                    }
                }
                None if joined => {
                    let last = blocks.last_mut().expect("hay un bloque anterior");
                    // Palabra cortada con guion al final de la línea.
                    if last.ends_with('-')
                        && line.text.chars().next().is_some_and(char::is_lowercase)
                    {
                        last.pop();
                    } else {
                        last.push(' ');
                    }
                    last.push_str(&line.text);
                }
                None => match bullet(&line.text) {
                    Some(rest) => blocks.push(format!("- {rest}")),
                    None => blocks.push(escape(&line.text)),
                },
            }
            previous = Some(line);
        }
    }

    // Los ítems de una lista van pegados; el resto, separado por una línea.
    let mut out = String::new();
    for (index, block) in blocks.iter().enumerate() {
        if index > 0 {
            let both_items = block.starts_with("- ") && blocks[index - 1].starts_with("- ");
            out.push_str(if both_items { "\n" } else { "\n\n" });
        }
        out.push_str(block);
    }
    out.push('\n');
    out
}

/// Evita que una línea común se lea como título, cita o lista.
fn escape(text: &str) -> String {
    match text.chars().next() {
        Some('#' | '>' | '+') => format!("\\{text}"),
        _ => text.to_owned(),
    }
}

pub fn pdf_to_markdown(bytes: &[u8]) -> Result<String, JobError> {
    let mut document = Document::load_mem(bytes).map_err(|_| JobError::Decode)?;
    if document.is_encrypted() && document.decrypt("").is_err() {
        return Err(JobError::Locked);
    }
    let mut cache = FontCache::new();
    let pages: Vec<Vec<Line>> = document
        .get_pages()
        .into_values()
        .map(|page| lines_of(page_pieces(&document, page, &mut cache)))
        .collect();
    if pages.iter().all(Vec::is_empty) {
        return Err(JobError::NoText);
    }
    Ok(assemble(pages))
}

/// UTF-8 (con o sin BOM), UTF-16 con BOM o, si no, Windows-1252: lo que guarda el Bloc de notas.
pub fn decode_text(bytes: &[u8]) -> String {
    if let Some((encoding, skip)) = encoding_rs::Encoding::for_bom(bytes) {
        return encoding
            .decode_without_bom_handling(&bytes[skip..])
            .0
            .into_owned();
    }
    match std::str::from_utf8(bytes) {
        Ok(text) => text.to_owned(),
        Err(_) => {
            // Con más letras bien que mal, es UTF-8 con algún byte roto.
            let (mut good, mut bad) = (0usize, 0usize);
            for chunk in bytes.utf8_chunks() {
                good += chunk.valid().chars().filter(|c| !c.is_ascii()).count();
                bad += usize::from(!chunk.invalid().is_empty());
            }
            if good > bad {
                return String::from_utf8_lossy(bytes).into_owned();
            }
            encoding_rs::WINDOWS_1252.decode(bytes).0.into_owned()
        }
    }
}

/// Texto plano a Markdown: títulos subrayados o en mayúsculas, viñetas y párrafos.
pub fn text_to_markdown(text: &str) -> String {
    let lines: Vec<&str> = text.lines().map(str::trim_end).collect();
    let mut out: Vec<String> = Vec::new();
    let mut index = 0;
    while index < lines.len() {
        let line = lines[index];
        let next = lines.get(index + 1).copied().unwrap_or("");
        let alone = (index == 0 || lines[index - 1].trim().is_empty()) && next.trim().is_empty();
        let trimmed = line.trim();
        let underline =
            |mark: char| !next.is_empty() && next.chars().all(|c| c == mark) && next.len() >= 3;
        if !trimmed.is_empty() && underline('=') {
            out.push(format!("# {trimmed}"));
            index += 2;
            continue;
        }
        if !trimmed.is_empty() && underline('-') {
            out.push(format!("## {trimmed}"));
            index += 2;
            continue;
        }
        let shouting = trimmed.chars().any(char::is_alphabetic)
            && trimmed.chars().all(|c| !c.is_lowercase())
            && trimmed.chars().count() <= 60
            && !trimmed.ends_with('.');
        if alone && shouting {
            out.push(format!("## {trimmed}"));
        } else if let Some(rest) = bullet(trimmed) {
            out.push(format!("- {rest}"));
        } else if trimmed.is_empty() {
            out.push(String::new());
        } else {
            out.push(escape(trimmed));
        }
        index += 1;
    }
    let mut joined = out.join("\n");
    while joined.contains("\n\n\n") {
        joined = joined.replace("\n\n\n", "\n\n");
    }
    format!("{}\n", joined.trim())
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::content::Operation;
    use lopdf::{Stream, dictionary};

    /// PDF con líneas (tamaño, y, texto) en una página.
    fn pdf(pages: &[&[(i64, i64, &str)]]) -> Vec<u8> {
        let mut document = Document::with_version("1.7");
        let pages_id = document.new_object_id();
        let font = document.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
            "Encoding" => "WinAnsiEncoding",
        });
        let resources = document.add_object(dictionary! {
            "Font" => dictionary! { "F1" => font },
        });
        let kids: Vec<Object> = pages
            .iter()
            .map(|lines| {
                let mut operations = Vec::new();
                for (size, y, text) in *lines {
                    operations.push(Operation::new("BT", vec![]));
                    operations.push(Operation::new("Tf", vec!["F1".into(), (*size).into()]));
                    operations.push(Operation::new("Td", vec![72.into(), (*y).into()]));
                    operations.push(Operation::new(
                        "Tj",
                        vec![Object::string_literal(
                            encoding_rs::WINDOWS_1252.encode(text).0.into_owned(),
                        )],
                    ));
                    operations.push(Operation::new("ET", vec![]));
                }
                let content = Content { operations }.encode().unwrap();
                let stream = document.add_object(Stream::new(dictionary! {}, content));
                document
                    .add_object(dictionary! {
                        "Type" => "Page", "Parent" => pages_id, "Contents" => stream,
                        "Resources" => resources,
                        "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
                    })
                    .into()
            })
            .collect();
        document.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages", "Kids" => kids, "Count" => pages.len() as i64,
            }),
        );
        let catalog = document.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        document.trailer.set("Root", catalog);
        let mut out = Vec::new();
        document.save_to(&mut out).unwrap();
        out
    }

    #[test]
    fn big_text_becomes_headings_and_close_lines_one_paragraph() {
        let bytes = pdf(&[&[
            (24, 720, "Informe anual"),
            (16, 680, "Resultados"),
            (11, 650, "Las ventas crecieron en todo"),
            (11, 636, "el país durante el año."),
            (11, 600, "Otro párrafo aparte."),
            (11, 570, "• Primer punto"),
            (11, 556, "• Segundo punto"),
        ]]);
        let markdown = pdf_to_markdown(&bytes).unwrap();
        assert_eq!(
            markdown,
            "# Informe anual\n\n## Resultados\n\n\
             Las ventas crecieron en todo el país durante el año.\n\n\
             Otro párrafo aparte.\n\n- Primer punto\n- Segundo punto\n"
        );
    }

    #[test]
    fn drops_headers_and_page_numbers_that_repeat() {
        let page = |n: &'static str| -> Vec<(i64, i64, &'static str)> {
            vec![
                (9, 760, "Manual de marca"),
                (11, 700, "Primer párrafo."),
                (11, 660, "Contenido propio de la página."),
                (11, 620, "Último párrafo."),
                (9, 40, n),
            ]
        };
        let (a, b, c) = (page("1"), page("2"), page("3"));
        let markdown = pdf_to_markdown(&pdf(&[&a, &b, &c])).unwrap();
        assert!(!markdown.contains("Manual de marca"));
        assert!(!markdown.contains('2'));
        assert_eq!(markdown.matches("Contenido propio").count(), 3);
        assert_eq!(markdown.matches("Primer párrafo").count(), 3);
    }

    #[test]
    fn a_pdf_without_text_says_so() {
        let bytes = pdf(&[&[]]);
        assert!(matches!(pdf_to_markdown(&bytes), Err(JobError::NoText)));
    }

    #[test]
    fn plain_text_gets_headings_and_bullets() {
        let text = "Lista de compras\n================\n\nVERDURAS\n\n• Tomate\n* Papa\n\n\n\nNotas sueltas.\n# no es título\n";
        assert_eq!(
            text_to_markdown(text),
            "# Lista de compras\n\n## VERDURAS\n\n- Tomate\n- Papa\n\nNotas sueltas.\n\\# no es título\n"
        );
    }

    #[test]
    fn reads_notepad_encodings() {
        assert_eq!(decode_text("año".as_bytes()), "año");
        assert_eq!(decode_text(&[0xEF, 0xBB, 0xBF, b'h', b'i']), "hi");
        assert_eq!(decode_text(&[b'a', 0xF1, b'o']), "año");
        assert_eq!(decode_text(&[0xFF, 0xFE, b'o', 0, b'k', 0]), "ok");
    }
}
