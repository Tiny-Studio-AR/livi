//! Archivos CSV y TSV: leerlos bien (separador, acentos, comillas) y entender qué hay en
//! cada columna. Las salidas están en `table_out`; el disco y los hilos, en `jobs`.

use std::sync::Arc;

use csv::StringRecord;
use serde::Serialize;

use crate::jobs::JobError;
use crate::markdown::decode_text;

/// Lo que puede separar una columna de otra, en el orden en que se prefiere si empatan.
const SEPARATORS: [u8; 4] = *b";,\t|";
/// Con cuánto del comienzo se decide el separador.
const SAMPLE_ROWS: usize = 200;
const SAMPLE_BYTES: usize = 256 * 1024;
/// Hasta dónde se busca el encabezado: muchos listados arrancan con un título.
const HEADER_WITHIN: usize = 20;
/// Excel guarda 15 cifras: un número más largo (un CBU) cambiaría al abrirlo.
const MAX_DIGITS: usize = 15;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Decimal {
    Comma,
    Dot,
}

/// Qué hay en una columna. Solo es de números si todas sus celdas lo son sin dudas:
/// un código con ceros adelante o un teléfono con guiones quedan como texto.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Column {
    Text,
    Number {
        decimal: Decimal,
        places: u16,
        grouped: bool,
    },
}

#[derive(Debug)]
pub struct Table {
    pub rows: Vec<StringRecord>,
    pub columns: Vec<Column>,
    /// La fila que nombra las columnas, si hay una.
    pub header: Option<usize>,
    pub separator: u8,
}

/// Las filas del texto. Lee como `csv`, con dos diferencias para no perder nada: una
/// comilla que no se cierra es una letra más (no se traga las filas que siguen) y un
/// renglón vacío es una fila vacía.
struct Rows<'a> {
    text: &'a str,
    separator: u8,
    at: usize,
    /// Ya no hay comillas que cierren de acá en adelante.
    literal: bool,
}

impl<'a> Rows<'a> {
    fn new(text: &'a str, separator: u8) -> Self {
        Self {
            text,
            separator,
            at: 0,
            literal: false,
        }
    }

    /// Dónde cierra la comilla que abre en `at`: la que tiene después un separador o el
    /// fin del renglón. Dos juntas son una escrita.
    fn closing(&mut self) -> Option<usize> {
        let bytes = self.text.as_bytes();
        let mut at = self.at + 1;
        while let Some(found) = bytes[at..].iter().position(|b| *b == b'"') {
            let quote = at + found;
            match bytes.get(quote + 1) {
                Some(b'"') => at = quote + 2,
                None | Some(b'\r' | b'\n') => return Some(quote),
                Some(next) if *next == self.separator => return Some(quote),
                Some(_) => return None,
            }
        }
        self.literal = true;
        None
    }

    fn cell(&mut self) -> std::borrow::Cow<'a, str> {
        let bytes = self.text.as_bytes();
        if !self.literal
            && bytes.get(self.at) == Some(&b'"')
            && let Some(quote) = self.closing()
        {
            let inside = &self.text[self.at + 1..quote];
            self.at = quote + 1;
            return if inside.contains('"') {
                inside.replace("\"\"", "\"").into()
            } else {
                inside.into()
            };
        }
        let end = bytes[self.at..]
            .iter()
            .position(|b| *b == self.separator || *b == b'\n' || *b == b'\r')
            .map_or(bytes.len(), |found| self.at + found);
        let cell = &self.text[self.at..end];
        self.at = end;
        cell.into()
    }
}

impl Iterator for Rows<'_> {
    type Item = StringRecord;

    fn next(&mut self) -> Option<StringRecord> {
        let bytes = self.text.as_bytes();
        if self.at >= bytes.len() {
            return None;
        }
        let mut row = StringRecord::new();
        loop {
            row.push_field(&self.cell());
            match bytes.get(self.at) {
                Some(b'\r') => {
                    self.at += if bytes.get(self.at + 1) == Some(&b'\n') {
                        2
                    } else {
                        1
                    };
                    return Some(row);
                }
                Some(b'\n') => {
                    self.at += 1;
                    return Some(row);
                }
                // Queda en el separador.
                Some(_) => self.at += 1,
                None => return Some(row),
            }
        }
    }
}

fn blank(row: &StringRecord) -> bool {
    row.iter().all(|cell| cell.trim().is_empty())
}

/// Excel puede dejar escrito el separador en la primera línea: `sep=;`.
fn declared(text: &str) -> Option<(u8, &str)> {
    let end = text.find('\n').unwrap_or(text.len());
    let line = text[..end].trim_end_matches('\r').trim_matches('"');
    let rest = text.get(end + 1..).unwrap_or("");
    let mark = line
        .strip_prefix("sep=")
        .or_else(|| line.strip_prefix("SEP="))?;
    match mark.as_bytes() {
        [mark] if mark.is_ascii() && *mark != b'"' => Some((*mark, rest)),
        _ => None,
    }
}

/// El separador que parte más parejas las primeras filas. La coma va última: también
/// aparece en los decimales y en "Pérez, Ana", así que en un empate gana el otro.
fn guess_separator(text: &str) -> u8 {
    let mut cut = text.len().min(SAMPLE_BYTES);
    while !text.is_char_boundary(cut) {
        cut -= 1;
    }
    let sample = &text[..cut];
    let mut best = (b',', 0.0f32, 0usize);
    for separator in SEPARATORS {
        let mut rows: Vec<StringRecord> = Rows::new(sample, separator)
            .filter(|row| !blank(row))
            .take(SAMPLE_ROWS)
            .collect();
        // La muestra pudo cortar la última fila por la mitad.
        if cut < text.len() && rows.len() > 1 && rows.len() < SAMPLE_ROWS {
            rows.pop();
        }
        if separator == b',' && only_decimals(&rows) {
            continue;
        }
        let lengths: Vec<usize> = rows.iter().map(StringRecord::len).collect();
        let usual = lengths
            .iter()
            .filter(|length| **length > 1)
            .map(|length| {
                (
                    lengths.iter().filter(|other| *other == length).count(),
                    *length,
                )
            })
            .max();
        let Some((same, columns)) = usual else {
            continue;
        };
        let even = same as f32 / lengths.len() as f32;
        let tie = (even - best.1).abs() <= 0.001;
        if (even > best.1 && !tie) || (tie && separator != b',' && columns > best.2) {
            best = (separator, even, columns);
        }
    }
    if best.2 == 0 { b';' } else { best.0 }
}

/// Una sola columna de importes: "Precio" arriba y "1,5" abajo. La coma no separa.
fn only_decimals(rows: &[StringRecord]) -> bool {
    let digits = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    let [first, rest @ ..] = rows else {
        return false;
    };
    first.len() == 1
        && rest.iter().any(|row| row.len() == 2)
        && rest.iter().all(|row| match row.len() {
            1 => true,
            2 => digits(row[0].trim_start_matches('-')) && digits(&row[1]),
            _ => false,
        })
}

/// Un número escrito con ese decimal, sus decimales y si separa los miles. `None` ante
/// la menor duda: ceros adelante, signo más, espacios, moneda o más cifras de las que
/// Excel guarda.
pub fn number(text: &str, decimal: Decimal) -> Option<(f64, u16, bool)> {
    let (point, group) = match decimal {
        Decimal::Comma => (',', '.'),
        Decimal::Dot => ('.', ','),
    };
    let digits = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    let (negative, body) = match text.strip_prefix('-') {
        Some(body) => (true, body),
        None => (false, text),
    };
    let (whole, fraction) = match body.split_once(point) {
        Some((whole, fraction)) if digits(fraction) => (whole, fraction),
        Some(_) => return None,
        None => (body, ""),
    };
    let grouped = whole.contains(group);
    let mut parts = whole.split(group);
    let first = parts.next()?;
    if !digits(first) || (grouped && first.len() > 3) {
        return None;
    }
    if parts.any(|part| part.len() != 3 || !digits(part)) {
        return None;
    }
    let whole: String = whole.chars().filter(|c| *c != group).collect();
    if (whole.len() > 1 && whole.starts_with('0')) || whole.len() + fraction.len() > MAX_DIGITS {
        return None;
    }
    let value: f64 = format!("{whole}.{fraction}0").parse().ok()?;
    Some((
        if negative { -value } else { value },
        fraction.len() as u16,
        grouped,
    ))
}

fn looks_numeric(text: &str) -> bool {
    text.bytes().any(|b| b.is_ascii_digit())
        && text
            .chars()
            .all(|c| c.is_ascii_digit() || " .,-+/:$%€".contains(c))
}

fn is_year(text: &str) -> bool {
    text.len() == 4
        && (text.starts_with("19") || text.starts_with("20"))
        && text.bytes().all(|b| b.is_ascii_digit())
}

/// La primera fila casi completa y sin números: la que nombra las columnas. Un año
/// también puede nombrar una, si abajo no hay otro.
fn find_header(rows: &[StringRecord], columns: usize) -> Option<usize> {
    let needed = (columns * 3).div_ceil(5).max(1);
    let index = rows.iter().take(HEADER_WITHIN).position(|row| {
        let filled = row.iter().filter(|cell| !cell.trim().is_empty()).count();
        filled >= needed
    })?;
    let below = rows[index + 1..].iter().find(|row| !blank(row))?;
    let mut named = false;
    for (column, cell) in rows[index].iter().enumerate() {
        let cell = cell.trim();
        if !looks_numeric(cell) {
            named |= !cell.is_empty();
        } else if !is_year(cell) || is_year(below.get(column).unwrap_or("").trim()) {
            return None;
        }
    }
    named.then_some(index)
}

/// Lo que da una columna leída con un decimal: decimales y si agrupa miles. `None` si
/// alguna celda no es un número o si juntas parecen códigos.
fn measure(rows: &[StringRecord], column: usize, decimal: Decimal) -> Option<(u16, bool)> {
    let mut found = None;
    let (mut fewest, mut padded, mut bare) = (u16::MAX, false, false);
    for cell in rows.iter().filter_map(|row| row.get(column)) {
        let cell = cell.trim();
        if cell.is_empty() {
            continue;
        }
        let (value, places, grouped) = number(cell, decimal)?;
        if places > 0 {
            fewest = fewest.min(places);
            padded |= cell.ends_with('0');
        }
        bare |= !grouped && value.abs() >= 1000.0;
        let (most, any) = found.unwrap_or((0, false));
        found = Some((places.max(most), grouped || any));
    }
    let (most, grouped) = found?;
    // "1.1" y "1.10" son dos cuentas distintas y el mismo número. Y si unos separan los
    // miles y otros no, alguno no es una cantidad.
    if (padded && fewest < most) || (grouped && bare) {
        return None;
    }
    found
}

/// Qué hay en cada columna. "1.234" puede ser mil doscientos o uno con dos: si la
/// columna no lo aclara deciden las otras, y si tampoco, queda como texto.
fn classify(rows: &[StringRecord], columns: usize, separator: u8) -> Vec<Column> {
    enum Seen {
        Text,
        Plain,
        Only(Decimal, u16, bool),
        Either([(u16, bool); 2]),
    }
    let seen: Vec<Seen> = (0..columns)
        .map(|column| {
            let comma = measure(rows, column, Decimal::Comma);
            let dot = measure(rows, column, Decimal::Dot);
            match (comma, dot) {
                (None, None) => Seen::Text,
                (Some((0, false)), Some((0, false))) => Seen::Plain,
                (Some(comma), Some(dot)) => Seen::Either([comma, dot]),
                (Some((places, grouped)), None) => Seen::Only(Decimal::Comma, places, grouped),
                (None, Some((places, grouped))) => Seen::Only(Decimal::Dot, places, grouped),
            }
        })
        .collect();
    let uses = |wanted: Decimal| {
        seen.iter()
            .any(|column| matches!(column, Seen::Only(decimal, ..) if *decimal == wanted))
    };
    let usual = match (uses(Decimal::Comma), uses(Decimal::Dot)) {
        (true, false) => Some(Decimal::Comma),
        // Con punto y coma los decimales suelen ir con coma: una columna con punto puede
        // ser de versiones, y no alcanza para decir que "1.234" es uno con dos.
        (false, true) if separator != b';' => Some(Decimal::Dot),
        _ => None,
    };
    seen.into_iter()
        .map(|column| match (column, usual) {
            (Seen::Plain, _) => Column::Number {
                decimal: Decimal::Dot,
                places: 0,
                grouped: false,
            },
            (Seen::Only(decimal, places, grouped), _) => Column::Number {
                decimal,
                places,
                grouped,
            },
            (Seen::Either(both), Some(decimal)) => {
                let (places, grouped) = both[usize::from(decimal == Decimal::Dot)];
                Column::Number {
                    decimal,
                    places,
                    grouped,
                }
            }
            _ => Column::Text,
        })
        .collect()
}

impl Table {
    pub fn parse(bytes: &[u8]) -> Result<Self, JobError> {
        let text = decode_text(bytes);
        // Un binario con la extensión cambiada: ningún texto lleva ceros.
        if text.contains('\0') {
            return Err(JobError::Decode);
        }
        let (separator, body) = match declared(&text) {
            Some(found) => found,
            None => (guess_separator(&text), text.as_str()),
        };
        let mut rows: Vec<StringRecord> = Rows::new(body, separator).collect();
        while rows.last().is_some_and(blank) {
            rows.pop();
        }
        // Un separador al final de cada fila deja una columna vacía: no se cuenta.
        let columns = rows
            .iter()
            .map(|row| {
                (0..row.len())
                    .rfind(|index| !row[*index].trim().is_empty())
                    .map_or(0, |last| last + 1)
            })
            .max()
            .unwrap_or(0);
        if columns == 0 {
            return Err(JobError::Empty);
        }
        let header = find_header(&rows, columns);
        let first = header.map_or(0, |header| header + 1);
        let kinds = classify(&rows[first..], columns, separator);
        Ok(Self {
            rows,
            columns: kinds,
            header,
            separator,
        })
    }

    pub fn cell(&self, row: usize, column: usize) -> &str {
        self.rows
            .get(row)
            .and_then(|cells| cells.get(column))
            .unwrap_or("")
    }

    /// Un pedazo, listo para pegar en Excel: tabulaciones entre celdas y comillas en lo
    /// que las necesita.
    pub fn copy(&self, area: Area) -> String {
        let mut out = String::new();
        let last_row = area.bottom.min(self.rows.len().saturating_sub(1));
        let last_column = area.right.min(self.columns.len().saturating_sub(1));
        for row in area.top..=last_row {
            for column in area.left..=last_column {
                if column > area.left {
                    out.push('\t');
                }
                let cell = self.cell(row, column);
                if area.top == last_row && area.left == last_column {
                    out.push_str(cell);
                } else if cell.contains(['\t', '\n', '\r', '"']) {
                    out.push('"');
                    out.push_str(&cell.replace('"', "\"\""));
                    out.push('"');
                } else {
                    out.push_str(cell);
                }
            }
            if row < last_row {
                out.push_str("\r\n");
            }
        }
        out
    }

    /// Las celdas que contienen lo buscado, sin mirar mayúsculas ni tildes, y cuántas
    /// son en total.
    pub fn find(&self, query: &str, limit: usize) -> Found {
        let wanted = fold(query.trim());
        let mut found = Found::default();
        if wanted.is_empty() {
            return found;
        }
        for (row, cells) in self.rows.iter().enumerate() {
            for (column, cell) in cells.iter().enumerate().take(self.columns.len()) {
                if !cell.is_empty() && fold(cell).contains(&wanted) {
                    found.total += 1;
                    if found.cells.len() < limit {
                        found.cells.push((row, column));
                    }
                }
            }
        }
        found
    }

    pub fn info(&self) -> Info {
        // El ancho sale de una muestra: medir un millón de filas para esto no vale.
        let step = (self.rows.len() / 1000).max(1);
        let widths = (0..self.columns.len())
            .map(|column| {
                let sampled = self.rows.iter().step_by(step).filter_map(|r| r.get(column));
                let header = self.header.map(|header| self.cell(header, column));
                sampled
                    .chain(header)
                    .map(|cell| cell.chars().take(80).count())
                    .max()
                    .unwrap_or(0)
            })
            .collect();
        Info {
            rows: self.rows.len(),
            widths,
            numeric: self.columns.iter().map(|c| *c != Column::Text).collect(),
            header: self.header,
            separator: char::from(self.separator),
        }
    }
}

/// Un rectángulo de celdas, con sus bordes incluidos.
#[derive(Clone, Copy, Debug, serde::Deserialize)]
pub struct Area {
    pub top: usize,
    pub left: usize,
    pub bottom: usize,
    pub right: usize,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Found {
    /// Fila y columna, en orden de lectura.
    pub cells: Vec<(usize, usize)>,
    pub total: usize,
}

#[derive(Debug, Serialize)]
pub struct Info {
    pub rows: usize,
    /// Letras de la celda más larga de cada columna, sobre una muestra.
    pub widths: Vec<usize>,
    pub numeric: Vec<bool>,
    pub header: Option<usize>,
    pub separator: char,
}

/// Minúsculas y sin tildes, igual que `fold` en `src/lib/search.ts` para las letras de
/// los idiomas de por acá.
fn fold(text: &str) -> String {
    text.chars()
        .flat_map(char::to_lowercase)
        .filter(|c| !('\u{300}'..='\u{36f}').contains(c))
        .map(|c| match c {
            'à'..='å' | 'ā' | 'ă' | 'ą' => 'a',
            'ç' | 'ć' | 'č' => 'c',
            'è'..='ë' | 'ē' | 'ę' | 'ě' => 'e',
            'ì'..='ï' | 'ī' => 'i',
            'ñ' | 'ń' | 'ň' => 'n',
            'ò'..='ö' | 'ō' | 'ő' => 'o',
            'ś' | 'š' | 'ş' => 's',
            'ù'..='ü' | 'ū' | 'ů' | 'ű' => 'u',
            'ý' | 'ÿ' => 'y',
            'ź' | 'ž' | 'ż' => 'z',
            other => other,
        })
        .collect()
}

/// La última tabla abierta: moverse por ella no vuelve a leer el archivo.
#[derive(Default)]
pub struct Opened(std::sync::Mutex<Option<(String, Arc<Table>)>>);

impl Opened {
    fn slot(&self) -> std::sync::MutexGuard<'_, Option<(String, Arc<Table>)>> {
        self.0.lock().unwrap_or_else(|broken| broken.into_inner())
    }

    fn load(&self, path: &str) -> Result<Arc<Table>, JobError> {
        let bytes = std::fs::read(path).map_err(|_| JobError::Read)?;
        let table = Arc::new(crate::jobs::guarded(|| Table::parse(&bytes))?);
        *self.slot() = Some((path.to_owned(), table.clone()));
        Ok(table)
    }

    fn get(&self, path: &str) -> Result<Arc<Table>, JobError> {
        let kept = self
            .slot()
            .as_ref()
            .filter(|(opened, _)| opened == path)
            .map(|(_, table)| table.clone());
        kept.map_or_else(|| self.load(path), Ok)
    }
}

async fn off_window<T: Send + 'static>(
    app: tauri::AppHandle,
    work: impl FnOnce(&Opened) -> Result<T, JobError> + Send + 'static,
) -> Result<T, JobError> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri::Manager;
        work(&app.state::<Opened>())
    })
    .await
    .map_err(|_| JobError::Read)?
}

/// Lee el archivo de nuevo: pudo cambiar desde la última vez.
#[tauri::command]
pub async fn open_table(app: tauri::AppHandle, path: String) -> Result<Info, JobError> {
    off_window(app, move |opened| Ok(opened.load(&path)?.info())).await
}

/// Más filas que estas no se ven de una vez.
const ROWS_AT_ONCE: usize = 500;

#[tauri::command]
pub async fn table_rows(
    app: tauri::AppHandle,
    path: String,
    from: usize,
    count: usize,
) -> Result<Vec<Vec<String>>, JobError> {
    off_window(app, move |opened| {
        let table = opened.get(&path)?;
        let rows = table.rows.iter().skip(from).take(count.min(ROWS_AT_ONCE));
        Ok(rows
            .map(|row| {
                row.iter()
                    .take(table.columns.len())
                    .map(str::to_owned)
                    .collect()
            })
            .collect())
    })
    .await
}

#[tauri::command]
pub async fn find_in_table(
    app: tauri::AppHandle,
    path: String,
    query: String,
    limit: usize,
) -> Result<Found, JobError> {
    off_window(app, move |opened| {
        Ok(opened.get(&path)?.find(&query, limit))
    })
    .await
}

#[tauri::command]
pub async fn copy_table(
    app: tauri::AppHandle,
    path: String,
    area: Area,
) -> Result<String, JobError> {
    off_window(app, move |opened| Ok(opened.get(&path)?.copy(area))).await
}

/// Al cerrar la tabla se suelta su memoria. Si ya se abrió otra, esa queda.
#[tauri::command]
pub fn close_table(opened: tauri::State<'_, Opened>, path: String) {
    let mut slot = opened.slot();
    if slot.as_ref().is_some_and(|(kept, _)| *kept == path) {
        *slot = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(text: &str) -> Table {
        Table::parse(text.as_bytes()).unwrap()
    }

    fn row(table: &Table, index: usize) -> Vec<&str> {
        table.rows[index].iter().collect()
    }

    const COMMA: Decimal = Decimal::Comma;
    const DOT: Decimal = Decimal::Dot;

    #[test]
    fn finds_the_separator_even_with_decimal_commas() {
        assert_eq!(parse("a,b\n1,2\n").separator, b',');
        assert_eq!(parse("a\tb\n1\t2\n").separator, b'\t');
        assert_eq!(parse("a|b\n1|2\n").separator, b'|');
        let decimals = parse("Producto;Precio;Peso\nPan;1,5;2,3\nMiel;10,25;0,5\n");
        assert_eq!(decimals.separator, b';');
        assert_eq!(row(&decimals, 1), ["Pan", "1,5", "2,3"]);
        // Todas las filas con una coma, pero el punto y coma parte más.
        let names = parse("Apellido, nombre;Edad;Ciudad\nPérez, Ana;30;Salta\n");
        assert_eq!(names.separator, b';');
    }

    #[test]
    fn a_single_column_is_a_table_too() {
        let table = parse("Correo\nana@ejemplo.com\n");
        assert_eq!(table.columns.len(), 1);
        assert_eq!(table.header, Some(0));
    }

    #[test]
    fn obeys_the_separator_excel_leaves_written() {
        let table = parse("sep=|\r\na|b;c\r\n1|2\r\n");
        assert_eq!(table.separator, b'|');
        assert_eq!(row(&table, 0), ["a", "b;c"]);
    }

    #[test]
    fn reads_accents_from_any_usual_encoding() {
        let text = "Diseño;Año\nSí;2026\n";
        let latin = encoding_rs::WINDOWS_1252.encode(text).0.into_owned();
        let bom = [b"\xef\xbb\xbf", text.as_bytes()].concat();
        let mut wide = vec![0xff, 0xfe];
        wide.extend(text.encode_utf16().flat_map(u16::to_le_bytes));
        for bytes in [text.as_bytes(), &latin, &bom, &wide] {
            assert_eq!(row(&Table::parse(bytes).unwrap(), 0), ["Diseño", "Año"]);
        }
    }

    #[test]
    fn quotes_keep_separators_line_breaks_and_quotes() {
        let table = parse("a,b\n\"uno, dos\",\"dice \"\"hola\"\"\ny sigue\"\n");
        assert_eq!(row(&table, 1), ["uno, dos", "dice \"hola\"\ny sigue"]);
    }

    #[test]
    fn a_separator_at_the_end_is_not_a_column() {
        assert_eq!(parse("a;b;\n1;2;\n").columns.len(), 2);
        // Pero una fila más larga que el resto no pierde lo suyo.
        assert_eq!(parse("a;b\n1;2\n3;4;extra\n").columns.len(), 3);
    }

    #[test]
    fn the_header_can_come_after_a_title() {
        let table = parse("Movimientos de diciembre\nFecha;Detalle;Importe\n01/12;Luz;12,50\n");
        assert_eq!(table.header, Some(1));
        assert!(matches!(table.columns[2], Column::Number { .. }));
        assert_eq!(parse("1;2\n3;4\n").header, None);
    }

    #[test]
    fn reads_numbers_only_when_there_is_no_doubt() {
        assert_eq!(number("1.234,50", COMMA), Some((1234.5, 2, true)));
        assert_eq!(number("1,234.50", DOT), Some((1234.5, 2, true)));
        assert_eq!(number("-12", DOT), Some((-12.0, 0, false)));
        assert_eq!(number("0,5", COMMA), Some((0.5, 1, false)));
        for doubt in [
            "007",
            "+54",
            "1.23.4",
            "12.34,5",
            "$ 10",
            "",
            "-",
            "1e5",
            "1,",
            ",5",
            "1 000",
            "2850590940090418135201",
            "1234.567,0",
        ] {
            assert_eq!(number(doubt, COMMA), None, "{doubt}");
        }
    }

    #[test]
    fn codes_and_phones_stay_as_text() {
        let table = parse(
            "Código;Teléfono;CBU;Cantidad\n0012;011-4444;2850590940090418135201;3\n12;1155;1;40\n",
        );
        assert_eq!(table.columns[0], Column::Text);
        assert_eq!(table.columns[1], Column::Text);
        assert_eq!(table.columns[2], Column::Text);
        assert!(matches!(table.columns[3], Column::Number { places: 0, .. }));
    }

    #[test]
    fn an_ambiguous_thousand_asks_the_other_columns() {
        let alone = parse("a;b\nx;1.234\ny;5.678\n");
        assert_eq!(alone.columns[1], Column::Text);
        let helped = parse("a;b;c\nx;1.234;2,5\ny;5.678;3,5\n");
        assert_eq!(
            helped.columns[1],
            Column::Number {
                decimal: COMMA,
                places: 0,
                grouped: true
            }
        );
    }

    #[test]
    fn a_decimal_comma_is_never_the_separator() {
        let bare = parse("1,5;2,5\n3,5;4,5\n");
        assert_eq!(bare.separator, b';');
        assert_eq!(row(&bare, 0), ["1,5", "2,5"]);
        let single = parse("Precio\n1,5\n-2,5\n\n10\n");
        assert_eq!(single.columns.len(), 1);
        assert_eq!(single.cell(1, 0), "1,5");
        assert!(matches!(single.columns[0], Column::Number { .. }));
        // Con un título arriba, la coma sigue separando.
        assert_eq!(parse("Título\na,b\n1,2\n").columns.len(), 2);
    }

    #[test]
    fn years_can_name_columns() {
        let table = parse("Producto;2024;2025\nPan;1.234,50;2.000,00\n");
        assert_eq!(table.header, Some(0));
        assert!(matches!(
            table.columns[1],
            Column::Number { grouped: true, .. }
        ));
        assert_eq!(parse("Pan;2024;1\nMiel;2025;2\n").header, None);
        // Un encabezado que no se reconoce no recibe el formato de los importes.
        let days = parse("x;1500\nPan;1.234,50\nMiel;2.000,00\n");
        assert_eq!(days.columns[1], Column::Text);
    }

    #[test]
    fn account_codes_do_not_become_the_same_number() {
        let table = parse("Cuenta;Nombre\n1.1;Caja\n1.10;Banco\n1.2;Otros\n");
        assert_eq!(table.columns[0], Column::Text);
        // Los importes de siempre, con o sin decimales, sí son números.
        let table = parse("a;b\nx;12\ny;12,50\nz;3,10\n");
        assert!(matches!(table.columns[1], Column::Number { places: 2, .. }));
    }

    #[test]
    fn a_column_of_versions_does_not_shrink_the_amounts() {
        let table = parse("Versión;Monto\n1.5;1.234\n2.5;5.678\n");
        assert_eq!(table.columns[1], Column::Text);
    }

    #[test]
    fn a_quote_that_never_closes_does_not_swallow_rows() {
        let table = parse("id\tnota\n1\t\"Hola\n2\tchau\n3\t\"foo\" bar\n4\t\"bien\"\n");
        assert_eq!(table.rows.len(), 5);
        assert_eq!(table.cell(1, 1), "\"Hola");
        assert_eq!(table.cell(3, 1), "\"foo\" bar");
        assert_eq!(table.cell(4, 1), "bien");
        assert_eq!(parse("a;b\n1;\"5 pulgadas\n2;x\n").rows.len(), 3);
    }

    #[test]
    fn empty_lines_keep_their_place() {
        let table = parse("Nota\na\n\nb\n\n\n");
        assert_eq!(table.rows.len(), 4);
        assert_eq!(table.cell(2, 0), "");
        assert_eq!(table.cell(3, 0), "b");
        assert_eq!(parse("\r\n\r\na,b\r\n1,2").header, Some(2));
    }

    #[test]
    fn one_bad_letter_does_not_change_the_encoding_of_the_rest() {
        let mut bytes = "Año;Diseño;Niño\n1;2;".as_bytes().to_vec();
        bytes.extend(b"\xff\n");
        assert_eq!(
            row(&Table::parse(&bytes).unwrap(), 0),
            ["Año", "Diseño", "Niño"]
        );
    }

    #[test]
    fn copies_a_piece_ready_for_excel() {
        let table = parse("a;b;c\n1;\"x\ty\";3\n");
        let area = |top, left, bottom, right| Area {
            top,
            left,
            bottom,
            right,
        };
        assert_eq!(table.copy(area(0, 0, 1, 1)), "a\tb\r\n1\t\"x\ty\"");
        assert_eq!(table.copy(area(1, 1, 1, 1)), "x\ty");
        // Un área más grande que la tabla se recorta.
        assert_eq!(table.copy(area(1, 2, 99, 99)), "3");
        assert_eq!(table.copy(area(50, 0, 60, 1)), "");
    }

    #[test]
    fn finds_without_looking_at_accents_or_case() {
        let table = parse("Nombre;Ciudad\nPÉREZ;Córdoba\nPerez;Salta\n");
        let found = table.find("pérez", 1);
        assert_eq!(found.cells, [(1, 0)]);
        assert_eq!(found.total, 2);
        assert_eq!(table.find("  ", 9), Found::default());
    }

    #[test]
    fn says_what_is_wrong_with_an_empty_or_binary_file() {
        assert_eq!(Table::parse(b"").unwrap_err(), JobError::Empty);
        assert_eq!(Table::parse(b"\n;;\n").unwrap_err(), JobError::Empty);
        assert_eq!(
            Table::parse(b"PK\x03\x04\0\0").unwrap_err(),
            JobError::Decode
        );
    }
}
