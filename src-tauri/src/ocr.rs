//! El texto de una página escaneada, leído con el lector de Windows
//! (Windows.Media.Ocr), sin internet. Sirve para buscar y copiar en el visor, y para
//! pasar a Markdown un PDF que es solo imagen.

use crate::jobs::JobError;
use crate::pdf_text::{Family, PageText, Span};

/// Un renglón leído, en puntos desde arriba a la izquierda de la página como se ve.
#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub text: String,
    pub x: f32,
    pub top: f32,
    pub width: f32,
    pub height: f32,
}

/// Lo leído de una página: renglones y palabras, en el orden en que los lee Windows,
/// y la página en puntos.
pub struct Read {
    pub lines: Vec<Line>,
    pub words: Vec<Line>,
    pub width: f32,
    pub height: f32,
}

/// Lee una página con el lector de Windows. Sin lector instalado para el idioma,
/// `NoText`.
#[cfg(windows)]
pub fn read(path: &str, index: u32) -> Result<Read, JobError> {
    use windows::Graphics::Imaging::BitmapDecoder;
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};

    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let engine = OcrEngine::TryCreateFromUserProfileLanguages().map_err(|_| JobError::NoText)?;
    let largest = OcrEngine::MaxImageDimension().unwrap_or(2600);
    let (png, width, height) = crate::preview::for_reading(path, index, largest)?;

    let read = (|| {
        let stream = InMemoryRandomAccessStream::new()?;
        let writer = DataWriter::CreateDataWriter(&stream)?;
        writer.WriteBytes(&png)?;
        writer.StoreAsync()?.join()?;
        writer.DetachStream()?;
        stream.Seek(0)?;
        let decoder = BitmapDecoder::CreateAsync(&stream)?.join()?;
        let pixels = decoder.PixelWidth()? as f32;
        let bitmap = decoder.GetSoftwareBitmapAsync()?.join()?;
        let result = engine.RecognizeAsync(&bitmap)?.join()?;
        // De píxeles de la imagen a puntos de la página.
        let k = width * 72.0 / 96.0 / pixels;
        let mut lines = Vec::new();
        let mut found = Vec::new();
        for line in result.Lines()? {
            let words = line.Words()?;
            let (mut left, mut top, mut right, mut bottom) = (f32::MAX, f32::MAX, 0f32, 0f32);
            for word in &words {
                let rect = word.BoundingRect()?;
                found.push(Line {
                    text: word.Text()?.to_string_lossy(),
                    x: rect.X * k,
                    top: rect.Y * k,
                    width: rect.Width * k,
                    height: rect.Height * k,
                });
                left = left.min(rect.X);
                top = top.min(rect.Y);
                right = right.max(rect.X + rect.Width);
                bottom = bottom.max(rect.Y + rect.Height);
            }
            let text = line.Text()?.to_string_lossy();
            if text.trim().is_empty() || right <= left {
                continue;
            }
            lines.push(Line {
                text,
                x: left * k,
                top: top * k,
                width: (right - left) * k,
                height: (bottom - top) * k,
            });
        }
        Ok::<_, windows::core::Error>((lines, found))
    })();
    let (lines, words) = read.map_err(|_| JobError::Decode)?;
    Ok(Read {
        lines,
        words,
        width: width * 72.0 / 96.0,
        height: height * 72.0 / 96.0,
    })
}

#[cfg(not(windows))]
pub fn read(_path: &str, _index: u32) -> Result<Read, JobError> {
    Err(JobError::Unsupported)
}

/// La página leída como tramos, igual que el texto de un PDF: el visor la muestra
/// encima del dibujo para buscar y copiar.
pub fn page_text(path: &str, index: u32) -> Result<PageText, JobError> {
    let read = read(path, index)?;
    Ok(PageText {
        width: read.width,
        height: read.height,
        spans: read.lines.into_iter().map(span_of).collect(),
        turned: 0,
        signed: false,
    })
}

/// Los tramos con letras disfrazadas toman lo que lee Windows en su lugar: las
/// palabras cuyo centro cae dentro del tramo, en orden. Si no se puede leer, quedan
/// marcados.
pub fn read_scrambled(path: &str, index: u32, page: &mut PageText) {
    if !page.spans.iter().any(|span| span.scrambled) {
        return;
    }
    let Ok(read) = read(path, index) else {
        return;
    };
    fill(&read.words, page);
}

fn fill(words: &[Line], page: &mut PageText) {
    for span in page.spans.iter_mut().filter(|span| span.scrambled) {
        let (left, right) = (span.x - 1.0, span.x + span.width + 1.0);
        let (top, bottom) = (span.y - span.size, span.y + span.size * 0.35);
        let inside: Vec<&str> = words
            .iter()
            .filter(|word| {
                let (x, y) = (word.x + word.width / 2.0, word.top + word.height / 2.0);
                x >= left && x <= right && y >= top && y <= bottom
            })
            .map(|word| word.text.as_str())
            .collect();
        if !inside.is_empty() {
            span.text = inside.join(" ");
            span.scrambled = false;
        }
    }
}

/// Un renglón como tramo. La caja que da Windows va de lo más alto de las letras a lo
/// más bajo: el cuerpo de la letra es parecido a esa altura y la línea de base queda
/// cerca de abajo.
fn span_of(line: Line) -> Span {
    Span {
        x: line.x,
        y: line.top + line.height * 0.8,
        width: line.width,
        size: line.height,
        text: line.text,
        family: Family::Sans,
        bold: false,
        color: [0.0; 3],
        font: String::new(),
        scrambled: false,
    }
}

/// Los renglones de una página en párrafos: un salto más grande que un renglón empieza
/// uno nuevo.
pub fn paragraphs(lines: &[Line]) -> String {
    let mut out = String::new();
    let mut previous: Option<&Line> = None;
    for line in lines {
        if let Some(before) = previous {
            let gap = line.top - (before.top + before.height);
            out.push_str(if gap > before.height.max(line.height) * 0.9 {
                "\n\n"
            } else {
                " "
            });
        }
        out.push_str(line.text.trim());
        previous = Some(line);
    }
    out
}

/// Todo el PDF leído, en Markdown sencillo: párrafos, y las páginas separadas.
pub fn markdown(path: &str) -> Result<String, JobError> {
    let total = crate::preview::page_count(path)?;
    let mut pages = Vec::new();
    for index in 0..total {
        let text = paragraphs(&read(path, index)?.lines);
        if !text.trim().is_empty() {
            pages.push(text);
        }
    }
    if pages.is_empty() {
        return Err(JobError::NoText);
    }
    Ok(pages.join("\n\n---\n\n") + "\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(text: &str, top: f32) -> Line {
        Line {
            text: text.to_owned(),
            x: 72.0,
            top,
            width: 200.0,
            height: 12.0,
        }
    }

    #[test]
    fn joins_close_lines_and_splits_paragraphs_on_a_gap() {
        let lines = [
            line("Hola", 100.0),
            line("mundo", 115.0),
            line("Otro párrafo", 160.0),
        ];
        assert_eq!(paragraphs(&lines), "Hola mundo\n\nOtro párrafo");
    }

    #[test]
    fn disguised_text_takes_the_words_read_in_its_place() {
        let mut page = PageText {
            width: 612.0,
            height: 792.0,
            spans: vec![span_of(line("x", 100.0)), span_of(line("y", 200.0))],
            turned: 0,
            signed: false,
        };
        page.spans[0].text = "ª⁄ ¢".to_owned();
        page.spans[0].scrambled = true;
        let words = [
            Line {
                text: "$".into(),
                x: 80.0,
                top: 101.0,
                width: 8.0,
                height: 10.0,
            },
            Line {
                text: "38.538,34".into(),
                x: 92.0,
                top: 101.0,
                width: 50.0,
                height: 10.0,
            },
            Line {
                text: "otro".into(),
                x: 80.0,
                top: 201.0,
                width: 20.0,
                height: 10.0,
            },
        ];
        fill(&words, &mut page);
        assert_eq!(page.spans[0].text, "$ 38.538,34");
        assert!(!page.spans[0].scrambled);
        assert_eq!(page.spans[1].text, "y");
    }

    #[test]
    fn a_line_becomes_a_span_with_its_baseline_near_the_bottom() {
        let span = span_of(line("Hola", 100.0));
        assert_eq!(span.size, 12.0);
        assert!(span.y > 100.0 && span.y < 112.0);
    }
}
