//! Quita las marcas de agua que el PDF guarda como tales: las anotaciones de marca de
//! agua y lo que la página etiqueta como `/Artifact` de tipo `/Watermark`. Una marca
//! dibujada como parte de la página no se distingue del resto y no se toca.

use lopdf::content::{Content, Operation};
use lopdf::{Document, Object, ObjectId};

use crate::jobs::JobError;
use crate::pdf;

/// El PDF sin sus marcas de agua. Sin ninguna que se pueda quitar, `NoMark`.
pub fn remove(bytes: &[u8]) -> Result<Vec<u8>, JobError> {
    let mut document = pdf::load(bytes)?;
    let pages: Vec<ObjectId> = document.get_pages().into_values().collect();
    let mut removed = 0;
    for page in pages {
        removed += remove_annotations(&mut document, page);
        removed += remove_marked(&mut document, page);
    }
    if removed == 0 {
        return Err(JobError::NoMark);
    }
    pdf::save(document)
}

fn is_watermark(document: &Document, annotation: &Object) -> bool {
    let dictionary = match annotation {
        Object::Reference(id) => document.get_dictionary(*id).ok(),
        Object::Dictionary(dictionary) => Some(dictionary),
        _ => None,
    };
    dictionary
        .and_then(|dictionary| dictionary.get(b"Subtype").ok())
        .and_then(|kind| kind.as_name().ok())
        == Some(b"Watermark".as_slice())
}

fn remove_annotations(document: &mut Document, page: ObjectId) -> usize {
    let Some(annotations) = document
        .get_dictionary(page)
        .ok()
        .and_then(|page| page.get(b"Annots").ok())
        .cloned()
    else {
        return 0;
    };
    let (list, holder) = match &annotations {
        Object::Array(list) => (list.clone(), None),
        Object::Reference(id) => match document.get_object(*id).and_then(Object::as_array) {
            Ok(list) => (list.clone(), Some(*id)),
            Err(_) => return 0,
        },
        _ => return 0,
    };
    let kept: Vec<Object> = list
        .iter()
        .filter(|annotation| !is_watermark(document, annotation))
        .cloned()
        .collect();
    let removed = list.len() - kept.len();
    if removed == 0 {
        return 0;
    }
    match holder {
        Some(id) => {
            document.objects.insert(id, Object::Array(kept));
        }
        None => {
            if let Ok(page) = document.get_dictionary_mut(page) {
                page.set("Annots", Object::Array(kept));
            }
        }
    }
    removed
}

/// Si las propiedades de un `BDC` dicen que lo que sigue es una marca de agua. Pueden
/// venir escritas ahí mismo o por nombre, en los recursos de la página.
fn marks_watermark(document: &Document, page: ObjectId, operation: &Operation) -> bool {
    let [tag, properties] = operation.operands.as_slice() else {
        return false;
    };
    if tag.as_name().ok() != Some(b"Artifact".as_slice()) {
        return false;
    }
    let found = match properties {
        Object::Dictionary(dictionary) => Some(dictionary.clone()),
        Object::Name(name) => pdf::inherited(document, page, b"Resources")
            .and_then(|resources| resolve(document, &resources))
            .and_then(|resources| resources.as_dict().ok().cloned())
            .and_then(|resources| resources.get(b"Properties").ok().cloned())
            .and_then(|all| resolve(document, &all))
            .and_then(|all| all.as_dict().ok().cloned())
            .and_then(|all| all.get(name).ok().cloned())
            .and_then(|one| resolve(document, &one))
            .and_then(|one| one.as_dict().ok().cloned()),
        _ => None,
    };
    found
        .and_then(|dictionary| dictionary.get(b"Subtype").ok().cloned())
        .and_then(|kind| kind.as_name().ok().map(<[u8]>::to_vec))
        .is_some_and(|kind| kind == b"Watermark")
}

fn resolve(document: &Document, object: &Object) -> Option<Object> {
    match object {
        Object::Reference(id) => document.get_object(*id).ok().cloned(),
        other => Some(other.clone()),
    }
}

/// Saca de la página los tramos marcados como marca de agua. Si la página no se puede
/// leer entera, queda como estaba: cortarla a medias perdería contenido.
fn remove_marked(document: &mut Document, page: ObjectId) -> usize {
    let data = document.get_page_content(page);
    let Ok(content) = Content::decode_strict(&data) else {
        return 0;
    };
    let mut kept = Vec::with_capacity(content.operations.len());
    let mut removed = 0;
    let mut skipping = 0usize;
    for operation in content.operations {
        if skipping > 0 {
            match operation.operator.as_str() {
                "BMC" | "BDC" => skipping += 1,
                "EMC" => skipping -= 1,
                _ => {}
            }
            continue;
        }
        if operation.operator == "BDC" && marks_watermark(document, page, &operation) {
            skipping = 1;
            removed += 1;
            continue;
        }
        kept.push(operation);
    }
    if removed == 0 {
        return 0;
    }
    let Ok(encoded) = (Content { operations: kept }).encode() else {
        return 0;
    };
    if document.change_page_content(page, encoded).is_err() {
        return 0;
    }
    removed
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::{Stream, dictionary};

    fn page_with(content: &str, annotations: Vec<Object>) -> Vec<u8> {
        let mut document = Document::with_version("1.7");
        let pages_id = document.new_object_id();
        let font = document.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
        });
        let contents =
            document.add_object(Stream::new(dictionary! {}, content.as_bytes().to_vec()));
        let page = document.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            "Contents" => contents,
            "Resources" => dictionary! { "Font" => dictionary! { "F1" => font } },
            "Annots" => annotations,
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

    fn text_of(bytes: &[u8]) -> String {
        let document = Document::load_mem(bytes).unwrap();
        let page = *document.get_pages().values().next().unwrap();
        String::from_utf8_lossy(&document.get_page_content(page)).into_owned()
    }

    #[test]
    fn removes_the_marked_watermark_and_keeps_the_rest() {
        let bytes = page_with(
            "BT /F1 12 Tf 72 720 Td (Hola) Tj ET \
             /Artifact <</Type /Pagination /Subtype /Watermark>> BDC \
             /OC /MC0 BDC BT /F1 48 Tf 100 400 Td (BORRADOR) Tj ET EMC EMC \
             BT /F1 12 Tf 72 700 Td (Chau) Tj ET",
            vec![],
        );
        let out = remove(&bytes).unwrap();
        let text = text_of(&out);
        assert!(text.contains("Hola") && text.contains("Chau"));
        assert!(!text.contains("BORRADOR"));
    }

    #[test]
    fn removes_watermark_annotations_only() {
        let watermark =
            Object::Dictionary(dictionary! { "Type" => "Annot", "Subtype" => "Watermark" });
        let link = Object::Dictionary(dictionary! { "Type" => "Annot", "Subtype" => "Link" });
        let bytes = page_with("BT /F1 12 Tf 72 720 Td (Hola) Tj ET", vec![watermark, link]);
        let out = remove(&bytes).unwrap();
        let document = Document::load_mem(&out).unwrap();
        let page = *document.get_pages().values().next().unwrap();
        let annotations = document
            .get_dictionary(page)
            .unwrap()
            .get(b"Annots")
            .unwrap();
        assert_eq!(annotations.as_array().unwrap().len(), 1);
    }

    #[test]
    fn says_so_when_there_is_nothing_to_remove() {
        let bytes = page_with("BT /F1 12 Tf 72 720 Td (Hola) Tj ET", vec![]);
        assert_eq!(remove(&bytes), Err(JobError::NoMark));
    }
}
