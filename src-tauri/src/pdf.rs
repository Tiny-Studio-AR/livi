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

fn load(bytes: &[u8]) -> Result<Document, JobError> {
    let mut document = Document::load_mem(bytes).map_err(|_| JobError::Decode)?;
    if document.is_encrypted() && document.decrypt("").is_err() {
        return Err(JobError::Locked);
    }
    if document.get_pages().is_empty() {
        return Err(JobError::Decode);
    }
    Ok(document)
}

fn save(mut document: Document) -> Result<Vec<u8>, JobError> {
    document.prune_objects();
    document.renumber_objects();
    document.compress();
    let mut out = Vec::new();
    document.save_to(&mut out).map_err(|_| JobError::Encode)?;
    Ok(out)
}

/// Busca un atributo en la página y, si no está, en sus padres.
fn inherited(document: &Document, page: ObjectId, key: &[u8]) -> Option<Object> {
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

fn number(document: &Document, object: &Object) -> i64 {
    let resolved = match object {
        Object::Reference(id) => document.get_object(*id).ok(),
        other => Some(other),
    };
    resolved.and_then(|o| o.as_i64().ok()).unwrap_or(0)
}

/// Rota todas las páginas, sumando a la rotación que ya tengan.
pub fn rotate(bytes: &[u8], turn: Turn) -> Result<Vec<u8>, JobError> {
    let mut document = load(bytes)?;
    for page in document.get_pages().into_values() {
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

/// Un PDF por página, en orden.
pub fn split(bytes: &[u8]) -> Result<Vec<Vec<u8>>, JobError> {
    let document = load(bytes)?;
    let total = document.get_pages().len() as u32;
    (1..=total)
        .map(|keep| {
            let mut single = document.clone();
            let others: Vec<u32> = (1..=total).filter(|n| *n != keep).collect();
            single.delete_pages(&others);
            save(single)
        })
        .collect()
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
/// Las que no aparecen quedan afuera.
pub fn edit(bytes: &[u8], pages: &[PageEdit]) -> Result<Vec<u8>, JobError> {
    let mut document = load(bytes)?;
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
    let catalog = document.catalog_mut().map_err(|_| JobError::Decode)?;
    catalog.set("Pages", pages_id);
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

    #[test]
    fn split_gives_one_file_per_page() {
        let parts = split(&sample(3)).unwrap();
        assert_eq!(parts.len(), 3);
        for (index, part) in parts.iter().enumerate() {
            assert_eq!(page_texts(part), [format!("{}", index + 1)]);
        }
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
        let edited = edit(&sample(3), &edits).unwrap();
        assert_eq!(page_texts(&edited), ["3", "1"]);
        assert_eq!(rotations(&edited), [90, 0]);
        let document = Document::load_mem(&edited).unwrap();
        for page in document.get_pages().into_values() {
            assert!(document.get_dictionary(page).unwrap().has(b"Resources"));
        }
    }

    #[test]
    fn edit_refuses_an_empty_result_or_a_missing_page() {
        assert!(edit(&sample(2), &[]).is_err());
        let missing = [PageEdit {
            index: 5,
            rotate: 0,
        }];
        assert!(edit(&sample(2), &missing).is_err());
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
