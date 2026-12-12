//! Operaciones de PDF sobre bytes: unir, separar en páginas y rotar.
//! El disco y los hilos los maneja `jobs`.

use lopdf::{Dictionary, Document, Object, ObjectId};
use serde::Deserialize;

use crate::jobs::JobError;

/// Atributos que una página puede heredar de sus nodos padre.
const INHERITED: [&[u8]; 4] = [b"Resources", b"MediaBox", b"CropBox", b"Rotate"];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Turn {
    Right,
    Half,
    Left,
}

impl Turn {
    fn degrees(self) -> i64 {
        match self {
            Turn::Right => 90,
            Turn::Half => 180,
            Turn::Left => 270,
        }
    }
}

pub(crate) fn load(bytes: &[u8]) -> Result<Document, JobError> {
    let mut document = Document::load_mem(bytes).map_err(|_| JobError::Decode)?;
    if document.is_encrypted() && document.decrypt("").is_err() {
        return Err(JobError::Locked);
    }
    if document.get_pages().is_empty() {
        return Err(JobError::Decode);
    }
    Ok(document)
}

/// Cuántas páginas tiene.
pub fn page_count(bytes: &[u8]) -> Result<usize, JobError> {
    Ok(load(bytes)?.get_pages().len())
}

/// Escribe el PDF compacto: los objetos chicos van juntos y comprimidos, como
/// los guarda cualquier programa actual (PDF 1.5). Baja el peso sin tocar el contenido.
pub fn write(document: &mut Document) -> Result<Vec<u8>, JobError> {
    let options = lopdf::SaveOptions::builder()
        .use_object_streams(true)
        .use_xref_streams(true)
        .compression_level(9)
        .build();
    let mut out = Vec::new();
    document
        .save_with_options(&mut out, options)
        .map_err(|_| JobError::Encode)?;
    Ok(out)
}

pub(crate) fn save(mut document: Document) -> Result<Vec<u8>, JobError> {
    document.prune_objects();
    document.renumber_objects();
    document.compress();
    write(&mut document)
}

/// Busca un atributo en la página y, si no está, en sus padres.
pub(crate) fn inherited(document: &Document, page: ObjectId, key: &[u8]) -> Option<Object> {
    let mut current = document.get_dictionary(page).ok()?;
    for _ in 0..64 {
        if let Ok(value) = current.get(key) {
            return Some(value.clone());
        }
        let parent = current.get(b"Parent").and_then(Object::as_reference).ok()?;
        current = document.get_dictionary(parent).ok()?;
    }
    None
}

pub(crate) fn number(document: &Document, object: &Object) -> i64 {
    let resolved = match object {
        Object::Reference(id) => document.get_object(*id).ok(),
        other => Some(other),
    };
    // Algunos programas guardan la rotación con decimales (90.0).
    resolved
        .and_then(|o| o.as_float().ok())
        .map(|value| value.round() as i64)
        .unwrap_or(0)
}

/// Rota todas las páginas, sumando a la rotación que ya tengan.
pub fn rotate(bytes: &[u8], turn: Turn) -> Result<Vec<u8>, JobError> {
    let mut document = load(bytes)?;
    let mut seen = std::collections::HashSet::new();
    for page in document.get_pages().into_values() {
        // Una página listada dos veces se gira una sola vez.
        if !seen.insert(page) {
            continue;
        }
        let current = inherited(&document, page, b"Rotate")
            .map(|value| number(&document, &value))
            .unwrap_or(0);
        let next = (current + turn.degrees()).rem_euclid(360);
        let dictionary = document
            .get_object_mut(page)
            .and_then(Object::as_dict_mut)
            .map_err(|_| JobError::Decode)?;
        dictionary.set("Rotate", next);
    }
    save(document)
}

/// Un PDF por página, en orden. Cada parte se entrega apenas está lista, para no
/// tener todas en memoria. Devuelve cuántas páginas tenía.
pub fn split_each(
    bytes: &[u8],
    mut part: impl FnMut(usize, usize, Vec<u8>) -> Result<(), JobError>,
) -> Result<usize, JobError> {
    let document = load(bytes)?;
    let pages: Vec<ObjectId> = document.get_pages().into_values().collect();
    let total = pages.len();
    if total < 2 {
        return Ok(total);
    }
    for (index, page) in pages.into_iter().enumerate() {
        part(index, total, single(&document, page)?)?;
    }
    Ok(total)
}

/// Anota las referencias que salen de un objeto.
fn references(object: &Object, found: &mut Vec<ObjectId>) {
    match object {
        Object::Reference(id) => found.push(*id),
        Object::Array(items) => items.iter().for_each(|item| references(item, found)),
        Object::Dictionary(dictionary) => dictionary
            .iter()
            .for_each(|(_, value)| references(value, found)),
        Object::Stream(stream) => stream
            .dict
            .iter()
            .for_each(|(_, value)| references(value, found)),
        _ => {}
    }
}

/// Un PDF con una sola página y lo que ella usa. Se copia solo eso: un documento
/// de cientos de páginas no se duplica entero por cada una.
fn single(source: &Document, page: ObjectId) -> Result<Vec<u8>, JobError> {
    let mut document = Document::with_version(source.version.clone());
    let pages_id = (source.max_id + 1, 0);
    let catalog_id = (source.max_id + 2, 0);
    let mut dictionary = flatten(source, page)?;
    dictionary.set("Parent", pages_id);

    let mut pending = Vec::new();
    references(&Object::Dictionary(dictionary.clone()), &mut pending);
    let info = source
        .trailer
        .get(b"Info")
        .and_then(Object::as_reference)
        .ok();
    pending.extend(info);
    let mut seen = std::collections::HashSet::from([page]);
    while let Some(id) = pending.pop() {
        if !seen.insert(id) {
            continue;
        }
        let Ok(object) = source.get_object(id) else {
            continue;
        };
        // Las otras páginas quedan afuera aunque un enlace o un formulario las nombre.
        let kind = object.type_name().unwrap_or_default();
        if kind == b"Page" || kind == b"Pages" {
            continue;
        }
        references(object, &mut pending);
        document.objects.insert(id, object.clone());
    }
    document
        .objects
        .insert(page, Object::Dictionary(dictionary));

    let mut node = Dictionary::new();
    node.set("Type", "Pages");
    node.set("Count", 1);
    node.set("Kids", vec![Object::Reference(page)]);
    document.objects.insert(pages_id, Object::Dictionary(node));
    let mut catalog = Dictionary::new();
    catalog.set("Type", "Catalog");
    catalog.set("Pages", pages_id);
    document
        .objects
        .insert(catalog_id, Object::Dictionary(catalog));
    document.trailer.set("Root", catalog_id);
    if let Some(info) = info {
        document.trailer.set("Info", info);
    }
    document.max_id = source.max_id + 2;
    save(document)
}

/// Copia a la página lo que heredaba de sus padres, para poder moverla de nodo.
fn flatten(document: &Document, page: ObjectId) -> Result<Dictionary, JobError> {
    let mut dictionary = document
        .get_dictionary(page)
        .map_err(|_| JobError::Decode)?
        .clone();
    for key in INHERITED {
        if !dictionary.has(key)
            && let Some(value) = inherited(document, page, key)
        {
            dictionary.set(key, value);
        }
    }
    Ok(dictionary)
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageEdit {
    /// Página del original, desde 0.
    pub index: u32,
    /// Grados a sumar: 0, 90, 180 o 270.
    pub rotate: u16,
}

/// Arma un PDF con las páginas elegidas, en ese orden y con su giro.
/// Las que no aparecen quedan afuera. `total` es cuántas páginas vio la
/// pantalla: si el motor cuenta otra cosa, el PDF está roto y no se toca.
pub fn edit(bytes: &[u8], pages: &[PageEdit], total: usize) -> Result<Vec<u8>, JobError> {
    let document = load(bytes)?;
    if document.get_pages().len() != total {
        return Err(JobError::Decode);
    }
    rebuild(&document, pages)
}

fn rebuild(source: &Document, pages: &[PageEdit]) -> Result<Vec<u8>, JobError> {
    let mut document = source.clone();
    let originals: Vec<ObjectId> = document.get_pages().into_values().collect();
    if pages.is_empty() {
        return Err(JobError::Encode);
    }

    let pages_id = document.new_object_id();
    let mut kids = Vec::with_capacity(pages.len());
    let mut used = std::collections::HashSet::new();
    for edit in pages {
        let original = *originals.get(edit.index as usize).ok_or(JobError::Decode)?;
        let mut dictionary = flatten(&document, original)?;
        let current = dictionary
            .get(b"Rotate")
            .map(|value| number(&document, value))
            .unwrap_or(0);
        dictionary.set("Rotate", (current + i64::from(edit.rotate)).rem_euclid(360));
        dictionary.set("Parent", pages_id);
        // Una página repetida necesita su propio objeto.
        let id = if used.insert(original) {
            original
        } else {
            document.new_object_id()
        };
        document.objects.insert(id, Object::Dictionary(dictionary));
        kids.push(Object::Reference(id));
    }

    let mut node = Dictionary::new();
    node.set("Type", "Pages");
    node.set("Count", kids.len() as i64);
    node.set("Kids", kids);
    document.objects.insert(pages_id, Object::Dictionary(node));
    // Lo que se saca se va del archivo de verdad: marcadores, estructura o
    // formularios no pueden seguir apuntando a una página quitada.
    let removed: Vec<ObjectId> = originals
        .iter()
        .filter(|id| !used.contains(*id))
        .copied()
        .collect();
    let had_annotations = removed.iter().any(|id| {
        document
            .get_dictionary(*id)
            .is_ok_and(|page| page.has(b"Annots"))
    });
    let old_nodes: Vec<ObjectId> = document
        .objects
        .iter()
        .filter(|(id, object)| **id != pages_id && object.type_name().ok() == Some(b"Pages"))
        .map(|(id, _)| *id)
        .collect();
    for id in removed.iter().chain(&old_nodes) {
        document.objects.insert(*id, Object::Null);
    }
    let catalog = document.catalog_mut().map_err(|_| JobError::Decode)?;
    catalog.set("Pages", pages_id);
    if !removed.is_empty() {
        catalog.remove(b"StructTreeRoot");
        catalog.remove(b"MarkInfo");
        if had_annotations {
            catalog.remove(b"AcroForm");
        }
    }
    save(document)
}

/// Une los PDF en el orden recibido.
pub fn merge(inputs: &[Vec<u8>]) -> Result<Vec<u8>, JobError> {
    let mut merged = Document::with_version("1.7");
    let mut kids: Vec<ObjectId> = Vec::new();
    let mut next_id = 1;

    for bytes in inputs {
        let mut document = load(bytes)?;
        document.renumber_objects_with(next_id);
        next_id = document.max_id + 1;

        // Las páginas pasan a colgar de un solo nodo: lo heredado se copia a cada una.
        let pages: Vec<ObjectId> = document.get_pages().into_values().collect();
        for page in &pages {
            let dictionary = flatten(&document, *page)?;
            document
                .objects
                .insert(*page, Object::Dictionary(dictionary));
        }
        kids.extend(pages);

        for (id, object) in document.objects {
            let kind = object.type_name().unwrap_or_default();
            if kind != b"Catalog" && kind != b"Pages" && kind != b"Outlines" && kind != b"Outline" {
                merged.objects.insert(id, object);
            }
        }
    }

    let pages_id = (next_id, 0);
    let catalog_id = (next_id + 1, 0);
    for kid in &kids {
        if let Ok(Object::Dictionary(page)) = merged.get_object_mut(*kid) {
            page.set("Parent", pages_id);
        }
    }
    let mut pages = Dictionary::new();
    pages.set("Type", "Pages");
    pages.set("Count", kids.len() as i64);
    pages.set(
        "Kids",
        kids.iter()
            .map(|id| Object::Reference(*id))
            .collect::<Vec<_>>(),
    );
    merged.objects.insert(pages_id, Object::Dictionary(pages));

    let mut catalog = Dictionary::new();
    catalog.set("Type", "Catalog");
    catalog.set("Pages", pages_id);
    merged
        .objects
        .insert(catalog_id, Object::Dictionary(catalog));
    merged.trailer.set("Root", catalog_id);
    merged.max_id = next_id + 1;

    save(merged)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use lopdf::content::{Content, Operation};
    use lopdf::{Stream, dictionary};

    /// PDF de prueba con `pages` páginas; cada una dice su número.
    pub fn sample(pages: u32) -> Vec<u8> {
        let mut document = Document::with_version("1.7");
        let pages_id = document.new_object_id();
        let font = document.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
        });
        let resources = document.add_object(dictionary! {
            "Font" => dictionary! { "F1" => font },
        });
        let kids: Vec<Object> = (1..=pages)
            .map(|n| {
                let content = Content {
                    operations: vec![
                        Operation::new("BT", vec![]),
                        Operation::new("Tf", vec!["F1".into(), 24.into()]),
                        Operation::new("Td", vec![72.into(), 720.into()]),
                        Operation::new("Tj", vec![Object::string_literal(format!("{n}"))]),
                        Operation::new("ET", vec![]),
                    ],
                };
                let stream =
                    document.add_object(Stream::new(dictionary! {}, content.encode().unwrap()));
                document
                    .add_object(dictionary! {
                        "Type" => "Page", "Parent" => pages_id, "Contents" => stream,
                    })
                    .into()
            })
            .collect();
        // Recursos y tamaño heredados del nodo padre, como hacen muchos programas.
        document.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages", "Kids" => kids, "Count" => pages as i64,
                "Resources" => resources,
                "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            }),
        );
        let catalog = document.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        document.trailer.set("Root", catalog);
        let mut out = Vec::new();
        document.save_to(&mut out).unwrap();
        out
    }

    fn page_texts(bytes: &[u8]) -> Vec<String> {
        let document = Document::load_mem(bytes).unwrap();
        let numbers: Vec<u32> = document.get_pages().keys().copied().collect();
        numbers
            .iter()
            .map(|n| document.extract_text(&[*n]).unwrap().trim().to_owned())
            .collect()
    }

    fn rotations(bytes: &[u8]) -> Vec<i64> {
        let document = Document::load_mem(bytes).unwrap();
        document
            .get_pages()
            .into_values()
            .map(|page| {
                inherited(&document, page, b"Rotate")
                    .map(|v| number(&document, &v))
                    .unwrap_or(0)
            })
            .collect()
    }

    #[test]
    fn merge_keeps_order_and_inherited_resources() {
        let merged = merge(&[sample(2), sample(3)]).unwrap();
        assert_eq!(page_texts(&merged), ["1", "2", "1", "2", "3"]);
        let document = Document::load_mem(&merged).unwrap();
        for page in document.get_pages().into_values() {
            let dictionary = document.get_dictionary(page).unwrap();
            assert!(dictionary.has(b"Resources"));
            assert!(dictionary.has(b"MediaBox"));
        }
    }

    fn split(bytes: &[u8]) -> Result<Vec<Vec<u8>>, JobError> {
        let mut parts = Vec::new();
        split_each(bytes, |_, _, part| {
            parts.push(part);
            Ok(())
        })?;
        Ok(parts)
    }

    #[test]
    fn removed_pages_leave_the_file_even_with_bookmarks() {
        let mut document = Document::load_mem(&sample(3)).unwrap();
        let pages: Vec<_> = document.get_pages().into_values().collect();
        // Un marcador que apunta a la página 2, la que se va a sacar.
        let outline = document.add_object(lopdf::dictionary! {
            "Title" => Object::string_literal("Secreto"),
            "Dest" => vec![Object::Reference(pages[1]), "Fit".into()],
        });
        let outlines = document.add_object(lopdf::dictionary! {
            "Type" => "Outlines", "First" => outline, "Last" => outline, "Count" => 1,
        });
        document.catalog_mut().unwrap().set("Outlines", outlines);
        let mut bytes = Vec::new();
        document.save_to(&mut bytes).unwrap();

        let keep = [
            PageEdit {
                index: 0,
                rotate: 0,
            },
            PageEdit {
                index: 2,
                rotate: 0,
            },
        ];
        let edited = edit(&bytes, &keep, 3).unwrap();
        assert_eq!(page_texts(&edited), ["1", "3"]);
        let all_text = Document::load_mem(&edited)
            .unwrap()
            .objects
            .values()
            .filter_map(|o| o.as_stream().ok())
            .filter_map(|s| s.decompressed_content().ok())
            .any(|content| String::from_utf8_lossy(&content).contains("(2)"));
        assert!(!all_text, "la página quitada sigue en el archivo");
    }

    #[test]
    fn edit_refuses_when_the_page_count_does_not_match() {
        let keep = [PageEdit {
            index: 0,
            rotate: 0,
        }];
        assert!(edit(&sample(3), &keep, 4).is_err());
    }

    #[test]
    fn split_gives_one_file_per_page() {
        let parts = split(&sample(3)).unwrap();
        assert_eq!(parts.len(), 3);
        for (index, part) in parts.iter().enumerate() {
            assert_eq!(page_texts(part), [format!("{}", index + 1)]);
        }
    }

    #[test]
    fn a_split_page_carries_only_what_it_uses() {
        let parts = split(&sample(3)).unwrap();
        let first = Document::load_mem(&parts[0]).unwrap();
        // La fuente heredada viaja con la página; el texto de las otras, no.
        let page = first.get_pages().into_values().next().unwrap();
        assert!(first.get_dictionary(page).unwrap().has(b"Resources"));
        let streams: Vec<String> = first
            .objects
            .values()
            .filter_map(|o| o.as_stream().ok())
            .filter_map(|s| s.decompressed_content().ok())
            .map(|content| String::from_utf8_lossy(&content).into_owned())
            .collect();
        assert!(streams.iter().any(|content| content.contains("(1)")));
        assert!(!streams.iter().any(|content| content.contains("(2)")));
    }

    #[test]
    fn saved_files_are_compact_and_still_open() {
        // Muchos objetos chicos: es donde juntarlos y comprimirlos más rinde.
        let source = sample(60);
        let rotated = rotate(&source, Turn::Right).unwrap();
        assert!(
            rotated.len() < source.len(),
            "{} -> {}",
            source.len(),
            rotated.len()
        );
        assert_eq!(rotations(&rotated), vec![90; 60]);
        assert_eq!(page_texts(&rotated).len(), 60);
    }

    #[test]
    fn rotate_adds_to_the_current_rotation() {
        let once = rotate(&sample(2), Turn::Right).unwrap();
        assert_eq!(rotations(&once), [90, 90]);
        let twice = rotate(&once, Turn::Half).unwrap();
        assert_eq!(rotations(&twice), [270, 270]);
        let back = rotate(&twice, Turn::Right).unwrap();
        assert_eq!(rotations(&back), [0, 0]);
        assert_eq!(page_texts(&back), ["1", "2"]);
    }

    #[test]
    fn edit_reorders_turns_and_drops_pages() {
        let edits = [
            PageEdit {
                index: 2,
                rotate: 90,
            },
            PageEdit {
                index: 0,
                rotate: 0,
            },
        ];
        let edited = edit(&sample(3), &edits, 3).unwrap();
        assert_eq!(page_texts(&edited), ["3", "1"]);
        assert_eq!(rotations(&edited), [90, 0]);
        let document = Document::load_mem(&edited).unwrap();
        for page in document.get_pages().into_values() {
            assert!(document.get_dictionary(page).unwrap().has(b"Resources"));
        }
    }

    #[test]
    fn edit_refuses_an_empty_result_or_a_missing_page() {
        assert!(edit(&sample(2), &[], 2).is_err());
        let missing = [PageEdit {
            index: 5,
            rotate: 0,
        }];
        assert!(edit(&sample(2), &missing, 2).is_err());
    }

    #[test]
    fn rejects_what_is_not_a_pdf() {
        assert!(matches!(
            rotate(b"hola", Turn::Right),
            Err(JobError::Decode)
        ));
        assert!(matches!(merge(&[b"hola".to_vec()]), Err(JobError::Decode)));
    }
}
