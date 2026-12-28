//! Una tabla en otro formato: Excel, PDF o Markdown. Lo que un formato no puede guardar
//! entero no se recorta: se avisa y no se escribe nada.

use lopdf::content::{Content, Operation};
use lopdf::{Dictionary, Document, Object, ObjectId, Stream, StringFormat, dictionary};
use rust_xlsxwriter::{Format, Workbook, Worksheet};
use serde::Deserialize;

use crate::jobs::{JobError, Stop};
use crate::table::{Column, Table, number};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Target {
    Xlsx,
    Pdf,
    Markdown,
}

impl Target {
    pub fn extension(self) -> &'static str {
        match self {
            Target::Xlsx => "xlsx",
            Target::Pdf => "pdf",
            Target::Markdown => "md",
        }
    }
}

/// `name` es el nombre del archivo, sin extensión: titula la hoja de Excel.
pub fn write(table: &Table, target: Target, name: &str, stop: Stop) -> Result<Vec<u8>, JobError> {
    match target {
        Target::Xlsx => xlsx(table, name, SHEET_ROWS, stop),
        Target::Pdf => pdf(table, stop),
        Target::Markdown => Ok(markdown(table).into_bytes()),
    }
}

// Los topes de una hoja de Excel.
const SHEET_ROWS: usize = 1_048_576;
const SHEET_COLUMNS: usize = 16_384;
const CELL_LETTERS: usize = 32_767;

/// Un nombre que Excel acepta para una hoja: 31 letras, sin sus signos reservados.
fn sheet_name(name: &str, index: usize) -> String {
    let ending = match index {
        0 => String::new(),
        n => format!(" {}", n + 1),
    };
    let mut clean = String::new();
    let mut room = 31 - ending.len();
    for letter in name.chars() {
        if letter.is_control() || "[]:*?/\\".contains(letter) {
            continue;
        }
        let Some(left) = room.checked_sub(letter.len_utf16()) else {
            break;
        };
        room = left;
        clean.push(letter);
    }
    let clean = clean.trim_matches(|c: char| c == '\'' || c.is_whitespace());
    // "History" es un nombre que Excel se guarda para sí.
    if clean.is_empty() || clean.eq_ignore_ascii_case("history") {
        format!("CSV{ending}")
    } else {
        format!("{clean}{ending}")
    }
}

fn xlsx(table: &Table, name: &str, sheet_rows: usize, stop: Stop) -> Result<Vec<u8>, JobError> {
    let too_long =
        |cell: &str| cell.len() > CELL_LETTERS && cell.encode_utf16().count() > CELL_LETTERS;
    if table.columns.len() > SHEET_COLUMNS || table.rows.iter().flatten().any(too_long) {
        return Err(JobError::Limit);
    }
    let bold = Format::new().set_bold();
    let formats: Vec<Option<Format>> = table
        .columns
        .iter()
        .map(|column| match column {
            Column::Text => None,
            Column::Number {
                places, grouped, ..
            } => {
                let mut shown = if *grouped { "#,##0" } else { "0" }.to_owned();
                if *places > 0 {
                    shown.push('.');
                    shown.extend(std::iter::repeat_n('0', usize::from(*places)));
                }
                Some(Format::new().set_num_format(shown))
            }
        })
        .collect();
    let widths = table.info().widths;
    let failed = |_| JobError::Encode;

    let write_row = |sheet: &mut Worksheet, to: usize, from: usize| {
        let heading = table.header == Some(from);
        let before = table.header.is_some_and(|header| from < header);
        for (index, cell) in table.rows[from].iter().enumerate() {
            let (Some(kind), Ok(column)) = (table.columns.get(index), u16::try_from(index)) else {
                break;
            };
            if cell.is_empty() {
                continue;
            }
            let row = to as u32;
            let value = match kind {
                Column::Number { decimal, .. } if !heading && !before => {
                    number(cell.trim(), *decimal)
                }
                _ => None,
            };
            // Todo lo demás va como texto: ni fechas adivinadas ni fórmulas de otro.
            match (value, &formats[index]) {
                (Some((value, ..)), Some(format)) => {
                    sheet.write_number_with_format(row, column, value, format)
                }
                _ if heading => sheet.write_string_with_format(row, column, cell, &bold),
                _ => sheet.write_string(row, column, cell),
            }
            .map_err(failed)?;
        }
        Ok(())
    };

    let mut book = Workbook::new();
    let mut next = 0;
    let mut index = 0;
    // Lo que no entra en una hoja sigue en otra, con el encabezado repetido.
    while next < table.rows.len() {
        let sheet = book.add_worksheet();
        sheet.set_name(sheet_name(name, index)).map_err(failed)?;
        for (column, width) in widths.iter().enumerate() {
            sheet
                .set_column_width(column as u16, (*width as f64 + 2.0).clamp(8.0, 60.0))
                .map_err(failed)?;
        }
        let mut at = 0;
        if let Some(header) = table.header {
            let frozen = if index == 0 { header + 1 } else { 1 };
            sheet.set_freeze_panes(frozen as u32, 0).map_err(failed)?;
            if index > 0 {
                write_row(sheet, 0, header)?;
                at = 1;
            }
        }
        while at < sheet_rows && next < table.rows.len() {
            if next.is_multiple_of(1000) && stop() {
                return Err(JobError::Cancelled);
            }
            write_row(sheet, at, next)?;
            at += 1;
            next += 1;
        }
        index += 1;
    }
    book.save_to_buffer().map_err(failed)
}

/// Una celda escrita para que al mostrarse diga lo mismo: sin itálicas, enlaces ni
/// etiquetas que no estaban.
fn plain(cell: &str) -> String {
    let link = cell.starts_with("http://") || cell.starts_with("https://");
    let mut out = String::with_capacity(cell.len());
    let mut letters = cell.trim().chars().peekable();
    while let Some(letter) = letters.next() {
        match letter {
            '\r' if letters.peek() == Some(&'\n') => continue,
            '\r' | '\n' => {
                out.push_str("<br>");
                continue;
            }
            '|' => out.push('\\'),
            '\\' | '`' | '*' | '_' | '[' | ']' | '<' | '~' if !link => out.push('\\'),
            '&' if !link
                && letters
                    .peek()
                    .is_some_and(|c| c.is_ascii_alphabetic() || *c == '#') =>
            {
                out.push('\\');
            }
            _ => {}
        }
        out.push(letter);
    }
    out
}

fn markdown(table: &Table) -> String {
    let columns = table.columns.len();
    let line = |row: usize| {
        let mut out = String::from("|");
        for column in 0..columns {
            out.push(' ');
            out.push_str(&plain(table.cell(row, column)));
            out.push_str(" |");
        }
        out.push('\n');
        out
    };
    let mut out = String::new();
    // Una tabla en Markdown necesita encabezado: sin uno, va vacío y no se pierde una fila.
    let first = match table.header {
        Some(header) => {
            for row in &table.rows[..header] {
                let words: Vec<String> = row
                    .iter()
                    .map(plain)
                    .filter(|cell| !cell.is_empty())
                    .collect();
                if !words.is_empty() {
                    // Un título que empieza con "#" o "-" no es un encabezado ni una lista.
                    if words[0].starts_with(['#', '-', '+', '>', '=']) {
                        out.push('\\');
                    }
                    out.push_str(&words.join(" "));
                    out.push_str("\n\n");
                }
            }
            out.push_str(&line(header));
            header + 1
        }
        None => {
            out.push_str(&format!("|{}\n", "  |".repeat(columns)));
            0
        }
    };
    out.push('|');
    for column in &table.columns {
        out.push_str(if *column == Column::Text {
            " --- |"
        } else {
            " ---: |"
        });
    }
    out.push('\n');
    for row in first..table.rows.len() {
        out.push_str(&line(row));
    }
    out
}

const LETTER: f32 = 9.0;
const LINE: f32 = 11.5;
const PAD: f32 = 4.0;
const MARGIN: f32 = 36.0;
/// Una celda larga baja de renglón en vez de ensanchar toda la hoja.
const WIDEST: f32 = 220.0;
const NARROWEST: f32 = 60.0;
const A4: (f32, f32) = (595.0, 842.0);
/// Lo más ancho que admite una página de PDF.
const PAGE_LIMIT: f32 = 14_400.0;
/// Más filas que estas son miles de hojas que nadie va a leer.
const PDF_ROWS: usize = 50_000;
const PDF_CELLS: usize = 2_000_000;

/// Anchos de Helvetica, del espacio a `~`, en milésimas de cuerpo.
#[rustfmt::skip]
const HELVETICA: [u16; 95] = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

/// La letra negrita mide un poco más; se redondea para arriba.
fn width_of(letters: &[u8], bold: bool) -> f32 {
    let sum: u32 = letters
        .iter()
        .map(|letter| match letter {
            b' '..=b'~' => u32::from(HELVETICA[usize::from(letter - b' ')]),
            0x85 | 0x89 | 0x8c | 0x97 | 0x99 | 0xc6 => 1000,
            0x9c | 0xe6 => 944,
            0xbc..=0xbe => 834,
            0xc0..=0xc5 | 0xc7..=0xcb | 0xd0..=0xde | 0xa9 | 0xae => 778,
            0xcc..=0xcf | 0xec..=0xef => 278,
            0xf8 | 0xdf => 611,
            _ => 556,
        })
        .sum();
    sum as f32 / 1000.0 * LETTER * if bold { 1.1 } else { 1.0 }
}

/// En la codificación de las letras de siempre. `None` si alguna no está: un emoji o
/// letras chinas saldrían como signos de pregunta.
fn encode(text: &str) -> Option<Vec<u8>> {
    let bytes = crate::pdf_text::win_ansi(text);
    let asked = text.chars().filter(|c| *c == '?').count();
    (bytes.iter().filter(|b| **b == b'?').count() == asked).then_some(bytes)
}

/// Los renglones de una celda, cortados por palabras; una palabra más larga que la
/// columna se parte.
fn wrap(text: &str, room: f32, bold: bool) -> Option<Vec<Vec<u8>>> {
    let mut lines = Vec::new();
    for paragraph in text.trim().lines() {
        let paragraph = encode(paragraph.trim_end())?;
        let mut line: Vec<u8> = Vec::new();
        for word in paragraph.split_inclusive(|letter| *letter == b' ') {
            if !line.is_empty()
                && width_of(&line, bold) + width_of(word.trim_ascii_end(), bold) > room
            {
                lines.push(std::mem::take(&mut line));
            }
            for letter in word {
                if *letter != b' ' && !line.is_empty() {
                    line.push(*letter);
                    let over = width_of(&line, bold) > room;
                    line.pop();
                    if over {
                        lines.push(std::mem::take(&mut line));
                    }
                }
                line.push(*letter);
            }
        }
        lines.push(line);
    }
    Some(lines)
}

struct Sheet {
    width: f32,
    height: f32,
    columns: Vec<f32>,
}

/// La hoja más chica donde entra la tabla: A4 parada, acostada o, con muchas columnas,
/// una más grande con la misma forma, que al imprimir se achica.
fn sheet_for(table: &Table) -> Result<Sheet, JobError> {
    let mut natural = vec![0f32; table.columns.len()];
    for (index, row) in table.rows.iter().enumerate() {
        let bold = table.header == Some(index);
        // El título de arriba puede pasar de su columna: no la ensancha.
        if table.header.is_some_and(|header| index < header) {
            continue;
        }
        for (cell, width) in row.iter().zip(&mut natural) {
            for line in cell.trim().lines() {
                let line = encode(line).ok_or(JobError::Letters)?;
                *width = width.max(width_of(&line, bold).min(WIDEST));
            }
        }
    }
    let pads = PAD * 2.0 * natural.len() as f32;
    let full: f32 = natural.iter().sum::<f32>() + pads;
    let squeezed: Vec<f32> = natural.iter().map(|width| width.min(NARROWEST)).collect();
    let least: f32 = squeezed.iter().sum::<f32>() + pads;
    let (narrow, wide) = (A4.0 - MARGIN * 2.0, A4.1 - MARGIN * 2.0);
    let (width, height) = if full <= narrow {
        A4
    } else if least <= wide {
        (A4.1, A4.0)
    } else {
        let width = least + MARGIN * 2.0;
        (width, width * A4.0 / A4.1)
    };
    if width > PAGE_LIMIT {
        return Err(JobError::Limit);
    }
    let room = width - MARGIN * 2.0;
    let columns = if full <= room {
        natural
    } else {
        // Lo que sobra se reparte entre las que más lo necesitan.
        let share = ((room - least) / (full - least)).max(0.0);
        natural
            .iter()
            .zip(&squeezed)
            .map(|(full, least)| least + (full - least) * share)
            .collect()
    };
    Ok(Sheet {
        width,
        height,
        columns: columns.iter().map(|width| width + PAD * 2.0).collect(),
    })
}

fn show(out: &mut Vec<Operation>, font: &str, size: f32, x: f32, y: f32, text: Vec<u8>) {
    out.push(Operation::new("BT", vec![]));
    out.push(Operation::new("Tf", vec![font.into(), size.into()]));
    out.push(Operation::new("Td", vec![x.into(), y.into()]));
    let text = Object::String(text, StringFormat::Literal);
    out.push(Operation::new("Tj", vec![text]));
    out.push(Operation::new("ET", vec![]));
}

fn rule(out: &mut Vec<Operation>, sheet: &Sheet, y: f32, gray: f32) {
    let right = MARGIN + sheet.columns.iter().sum::<f32>();
    out.push(Operation::new("G", vec![gray.into()]));
    out.push(Operation::new("m", vec![MARGIN.into(), y.into()]));
    out.push(Operation::new("l", vec![right.into(), y.into()]));
    out.push(Operation::new("S", vec![]));
}

type Cells = Vec<Vec<Vec<u8>>>;

fn pdf(table: &Table, stop: Stop) -> Result<Vec<u8>, JobError> {
    if table.rows.len() > PDF_ROWS || table.rows.len() * table.columns.len() > PDF_CELLS {
        return Err(JobError::Limit);
    }
    let sheet = sheet_for(table)?;
    let cells_of = |row: usize| -> Result<Cells, JobError> {
        let bold = table.header == Some(row);
        sheet
            .columns
            .iter()
            .enumerate()
            .map(|(column, width)| {
                wrap(table.cell(row, column), width - PAD * 2.0 + 0.5, bold)
                    .ok_or(JobError::Letters)
            })
            .collect()
    };
    let tall = |cells: &Cells| cells.iter().map(Vec::len).max().unwrap_or(0).max(1);
    let bottom = MARGIN + 14.0;
    let top = sheet.height - MARGIN;
    let heading = match table.header {
        Some(header) => Some(cells_of(header)?),
        None => None,
    };
    // Un encabezado enorme se escribe una vez: repetido no dejaría lugar para las filas.
    let repeats = heading
        .as_ref()
        .is_some_and(|cells| tall(cells) as f32 * LINE < (top - bottom) / 3.0);

    let mut pages = Pages::new();
    let mut y = top;
    let draw =
        |out: &mut Vec<Operation>, cells: &Cells, from: usize, to: usize, y: f32, bold: bool| {
            let mut x = MARGIN;
            for ((lines, width), kind) in cells.iter().zip(&sheet.columns).zip(&table.columns) {
                for (at, line) in lines.iter().take(to).skip(from).enumerate() {
                    let line = line.trim_ascii_end().to_vec();
                    if line.is_empty() {
                        continue;
                    }
                    let left = match kind {
                        Column::Text => x + PAD,
                        Column::Number { .. } => x + width - PAD - width_of(&line, bold),
                    };
                    let base = y - PAD - LETTER * 0.8 - at as f32 * LINE;
                    show(
                        out,
                        if bold { "F2" } else { "F1" },
                        LETTER,
                        left,
                        base,
                        line,
                    );
                }
                x += width;
            }
        };

    for row in 0..table.rows.len() {
        if row.is_multiple_of(500) && stop() {
            return Err(JobError::Cancelled);
        }
        if table.header.is_some_and(|header| row < header) {
            // El título va corrido, sin columnas.
            let words: Vec<&str> = table.rows[row]
                .iter()
                .map(str::trim)
                .filter(|c| !c.is_empty())
                .collect();
            let room = sheet.width - MARGIN * 2.0;
            for line in wrap(&words.join("  "), room, false).ok_or(JobError::Letters)? {
                if y - LINE - PAD < bottom {
                    pages.turn()?;
                    y = top;
                }
                show(
                    &mut pages.open,
                    "F1",
                    LETTER,
                    MARGIN + PAD,
                    y - PAD - LETTER * 0.8,
                    line,
                );
                y -= LINE + PAD;
            }
            continue;
        }
        let bold = table.header == Some(row);
        let cells = match (&heading, bold) {
            (Some(cells), true) => cells.clone(),
            _ => cells_of(row)?,
        };
        let lines = tall(&cells);
        let mut done = 0;
        while done < lines {
            let fits = ((y - bottom - PAD * 2.0) / LINE).floor().max(0.0) as usize;
            let fresh = y >= top - 0.1;
            // La fila que no entra pasa entera a la otra hoja; solo se parte la que no
            // entraría en ninguna.
            let whole = ((top - bottom - PAD * 2.0) / LINE).floor() as usize;
            if fits < lines - done && !fresh && (lines - done <= whole / 2 || fits == 0) {
                pages.turn()?;
                y = top;
                if let (Some(cells), true, true) = (&heading, repeats, !bold) {
                    let page = &mut pages.open;
                    let count = tall(cells);
                    draw(page, cells, 0, count, y, true);
                    y -= count as f32 * LINE + PAD * 2.0;
                    rule(page, &sheet, y, 0.35);
                }
                continue;
            }
            let take = fits.max(1).min(lines - done);
            let page = &mut pages.open;
            draw(page, &cells, done, done + take, y, bold);
            y -= take as f32 * LINE + PAD * 2.0;
            done += take;
            rule(page, &sheet, y, if bold { 0.35 } else { 0.85 });
        }
    }
    assemble(pages, &sheet)
}

/// Las hojas ya escritas y la que se está dibujando. Cada una pasa a bytes al terminarla:
/// guardar las operaciones de miles de hojas no entraría en memoria.
struct Pages {
    done: Vec<Vec<u8>>,
    open: Vec<Operation>,
}

impl Pages {
    fn new() -> Self {
        Self {
            done: Vec::new(),
            open: vec![Operation::new("w", vec![0.5.into()])],
        }
    }

    fn turn(&mut self) -> Result<(), JobError> {
        let next = vec![Operation::new("w", vec![0.5.into()])];
        let operations = std::mem::replace(&mut self.open, next);
        let bytes = Content { operations }.encode();
        self.done.push(bytes.map_err(|_| JobError::Encode)?);
        Ok(())
    }
}

fn assemble(mut pages: Pages, sheet: &Sheet) -> Result<Vec<u8>, JobError> {
    let mut document = Document::with_version("1.5");
    let tree = document.new_object_id();
    let mut fonts = Dictionary::new();
    for (key, name) in [("F1", "Helvetica"), ("F2", "Helvetica-Bold")] {
        let font = document.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => name,
            "Encoding" => "WinAnsiEncoding",
        });
        fonts.set(key, font);
    }
    let resources = document.add_object(dictionary! { "Font" => fonts });
    pages.turn()?;
    let total = pages.done.len();
    let mut kids: Vec<Object> = Vec::with_capacity(total);
    for (index, mut content) in pages.done.into_iter().enumerate() {
        let mark = format!("{} / {total}", index + 1).into_bytes();
        let x = sheet.width - MARGIN - width_of(&mark, false);
        let mut operations = vec![Operation::new("g", vec![0.4.into()])];
        show(&mut operations, "F1", 8.0, x, MARGIN - 4.0, mark);
        let foot = Content { operations }.encode();
        content.push(b'\n');
        content.extend(foot.map_err(|_| JobError::Encode)?);
        let content = document.add_object(Stream::new(Dictionary::new(), content));
        let page: ObjectId = document.add_object(dictionary! {
            "Type" => "Page", "Parent" => tree, "Contents" => content,
            "Resources" => resources,
            "MediaBox" => vec![0.into(), 0.into(), sheet.width.into(), sheet.height.into()],
        });
        kids.push(page.into());
    }
    document.objects.insert(
        tree,
        dictionary! { "Type" => "Pages", "Count" => total as i64, "Kids" => kids }.into(),
    );
    let catalog = document.add_object(dictionary! { "Type" => "Catalog", "Pages" => tree });
    document.trailer.set("Root", catalog);
    crate::pdf::save(document)
}

#[cfg(test)]
mod tests {
    use super::*;

    const GO: Stop = &|| false;

    fn parse(text: &str) -> Table {
        Table::parse(text.as_bytes()).unwrap()
    }

    /// Una parte del .xlsx, que es un zip: se busca por su nombre y se descomprime.
    fn part(book: &[u8], name: &str) -> String {
        use std::io::Read;
        let mut at = 0;
        while let Some(found) = book[at..].windows(4).position(|w| w == b"PK\x01\x02") {
            let entry = &book[at + found..];
            let short = |i: usize| u16::from_le_bytes([entry[i], entry[i + 1]]) as usize;
            let long = |i: usize| short(i) | short(i + 2) << 16;
            if &entry[46..46 + short(28)] == name.as_bytes() {
                let start = long(42);
                let skip =
                    |i: usize| u16::from_le_bytes([book[start + i], book[start + i + 1]]) as usize;
                let data = &book[start + 30 + skip(26) + skip(28)..][..long(20)];
                let mut out = String::new();
                flate2::read::DeflateDecoder::new(data)
                    .read_to_string(&mut out)
                    .unwrap();
                return out;
            }
            at += found + 46;
        }
        panic!("falta {name}");
    }

    #[test]
    fn excel_gets_numbers_as_numbers_and_codes_as_text() {
        let table = parse("Código;Precio\n007;1.234,50\n008;2,00\n");
        let book = write(&table, Target::Xlsx, "ventas", GO).unwrap();
        let sheet = part(&book, "xl/worksheets/sheet1.xml");
        assert!(sheet.contains("<v>1234.5</v>"), "{sheet}");
        assert!(sheet.contains("state=\"frozen\""));
        let strings = part(&book, "xl/sharedStrings.xml");
        assert!(strings.contains("<t>007</t>") && strings.contains("Código"));
        assert!(part(&book, "xl/workbook.xml").contains("name=\"ventas\""));
    }

    #[test]
    fn a_formula_from_someone_else_is_only_text() {
        let table = parse("a,b\n\"=HYPERLINK(\"\"http://x\"\")\",1\n");
        let book = write(&table, Target::Xlsx, "x", GO).unwrap();
        assert!(!part(&book, "xl/worksheets/sheet1.xml").contains("<f>"));
    }

    #[test]
    fn what_does_not_fit_in_a_sheet_goes_on_in_another() {
        let table = parse("n\n1\n2\n3\n4\n");
        let book = xlsx(&table, "largo", 3, GO).unwrap();
        let second = part(&book, "xl/worksheets/sheet2.xml");
        assert!(second.contains("<v>3</v>") && second.contains("<v>4</v>"));
        assert!(!second.contains("<v>2</v>"));
        assert!(part(&book, "xl/workbook.xml").contains("largo 2"));
    }

    #[test]
    fn a_cell_too_long_for_excel_is_not_cut() {
        let table = parse(&format!("a;b\n{};1\n", "x".repeat(CELL_LETTERS + 1)));
        assert_eq!(write(&table, Target::Xlsx, "x", GO), Err(JobError::Limit));
    }

    #[test]
    fn sheet_names_are_ones_excel_accepts() {
        assert_eq!(sheet_name("ventas [2026]: a/b", 0), "ventas 2026 ab");
        assert_eq!(sheet_name("'", 0), "CSV");
        assert_eq!(sheet_name(&"ñ".repeat(50), 1).encode_utf16().count(), 31);
    }

    #[test]
    fn markdown_escapes_what_would_break_the_table() {
        let table = parse("Título\nNombre;Total\na|b;1\n\"dos\nlíneas\";2\n");
        assert_eq!(
            markdown(&table),
            "Título\n\n| Nombre | Total |\n| --- | ---: |\n| a\\|b | 1 |\n| dos<br>líneas | 2 |\n"
        );
        assert!(markdown(&parse("1;2\n3;4\n")).starts_with("|  |  |\n| ---: | ---: |\n| 1 | 2 |"));
    }

    #[test]
    fn markdown_shows_the_same_letters_it_was_given() {
        let table = parse(
            "# Lista\nCorreo;Clave\nAna <ana@x.com>;2*3 __init__\nhttps://x.com/a_b;\"A&B &amp;\"\n",
        );
        let text = markdown(&table);
        assert!(text.starts_with("\\# Lista\n"), "{text}");
        assert!(text.contains("Ana \\<ana@x.com>"));
        assert!(text.contains("2\\*3 \\_\\_init\\_\\_"));
        assert!(text.contains("https://x.com/a_b |") && text.contains("\\&amp;"));
    }

    fn texts(bytes: &[u8]) -> Vec<String> {
        let total = crate::pdf::page_count(bytes).unwrap();
        (0..total)
            .map(|page| {
                let page = crate::pdf_text::page_text(bytes, page).unwrap();
                page.spans
                    .iter()
                    .map(|s| s.text.as_str())
                    .collect::<Vec<_>>()
                    .join("\n")
            })
            .collect()
    }

    #[test]
    fn the_pdf_has_every_row_and_repeats_the_header() {
        let mut text = String::from("Artículo;Precio\n");
        for index in 0..200 {
            text.push_str(&format!("cosa{index};{index},50\n"));
        }
        let pages = texts(&write(&parse(&text), Target::Pdf, "x", GO).unwrap());
        assert!(pages.len() > 2);
        assert!(pages.iter().all(|page| page.contains("Artículo")));
        let all = pages.join("\n");
        for index in 0..200 {
            assert!(
                all.lines()
                    .any(|line| line.contains(&format!("cosa{index}"))),
                "{index}"
            );
        }
    }

    #[test]
    fn a_cell_longer_than_a_page_keeps_all_its_text() {
        let words: Vec<String> = (0..3000).map(|n| format!("p{n}.")).collect();
        let text = format!("Nota;N\n{};1\ncorta;2\n", words.join(" "));
        let pages = texts(&write(&parse(&text), Target::Pdf, "x", GO).unwrap());
        assert!(pages.len() > 1);
        let all = pages.join("\n");
        for word in &words {
            assert!(all.contains(word.as_str()), "{word}");
        }
        assert!(all.contains("corta"));
    }

    #[test]
    fn many_columns_make_a_bigger_page_not_a_cut_table() {
        let names: Vec<String> = (0..60).map(|n| format!("columna{n}")).collect();
        let text = format!(
            "{}\n{}\n",
            names.join(";"),
            vec!["dato largo de prueba"; 60].join(";")
        );
        let bytes = write(&parse(&text), Target::Pdf, "x", GO).unwrap();
        assert!(texts(&bytes)[0].contains("columna59"));
        assert!(crate::pdf_text::page_text(&bytes, 0).unwrap().width > A4.1);
    }

    #[test]
    fn letters_the_pdf_cannot_write_are_an_error_not_question_marks() {
        assert_eq!(
            write(&parse("a;b\nhola 😀;1\n"), Target::Pdf, "x", GO),
            Err(JobError::Letters)
        );
        assert!(write(&parse("a;b\n¿sí? €;1\n"), Target::Pdf, "x", GO).is_ok());
    }

    #[test]
    fn stops_when_asked() {
        let table = parse("a;b\n1;2\n");
        for target in [Target::Xlsx, Target::Pdf] {
            assert_eq!(
                write(&table, target, "x", &|| true),
                Err(JobError::Cancelled)
            );
        }
    }
}
