import { createContext, useContext } from 'react'

export type Lang = 'es' | 'en'

const es = {
  'files.add': 'Agregar archivos',
  'files.clear': 'Vaciar',
  'files.remove': 'Quitar',
  'files.reveal': 'Mostrar en la carpeta',
  'files.count.one': '1 archivo',
  'files.count.many': '{n} archivos',
  'files.skipped.one': 'Un archivo no se agregó. Livi abre PDF, JPG, PNG, WebP y texto.',
  'files.skipped.many': '{n} archivos no se agregaron. Livi abre PDF, JPG, PNG, WebP y texto.',
  'drop.title': 'Arrastrá tus archivos acá',
  'drop.body': 'PDF, JPG, PNG, WebP o texto. Nada sale de tu compu.',
  'drop.over': 'Soltá para agregarlos',
  'kind.image': 'Imagen',
  'kind.pdf': 'PDF',
  'kind.text': 'Texto',
  'picker.filter': 'PDF, imágenes y texto',
  'action.label': 'Qué hacer con las imágenes',
  'action.field': 'Acción',
  'action.compress': 'Comprimir',
  'action.convert': 'Convertir',
  'action.resize': 'Cambiar tamaño',
  'action.run.compress': 'Comprimir {n}',
  'action.run.convert': 'Convertir {n}',
  'action.run.resize': 'Cambiar tamaño de {n}',
  'action.images.one': '1 imagen',
  'action.images.many': '{n} imágenes',
  'preset.label': 'Destino',
  'preset.whatsapp': 'Para WhatsApp',
  'preset.mail': 'Para mail',
  'preset.web': 'Para la web',
  'preset.weight': 'Solo el peso',
  'format.label': 'Formato',
  'size.label': 'Lado mayor',
  'describe.sameFormat': 'Mismo formato',
  'describe.upTo': 'hasta {n} px',
  'describe.sameSize': 'mismo tamaño',
  'describe.keep': 'El original no se toca.',
  'describe.lossless': 'PNG no pierde calidad, pero pesa más.',
  'progress.count': '{done} de {total}',
  'result.saved': 'Listo. Ahorraste {n}.',
  'result.grew': 'Listo. Los archivos nuevos pesan {n} más.',
  'result.same': 'Listo.',
  'result.unchanged': 'Ya estaba liviana',
  'result.reveal': 'Mostrar resultados',
  'error.read': 'No se pudo leer el archivo.',
  'error.unsupported': 'Livi todavía no abre este formato.',
  'error.decode': 'La imagen está dañada o incompleta.',
  'error.encode': 'No se pudo convertir.',
  'error.write': 'No se pudo guardar. Revisá que la carpeta permita escribir.',
  'update.available': 'Hay una versión nueva: {n}',
  'update.install': 'Actualizar',
  'update.installing': 'Actualizando…',
  'credit.by': 'Hecho por',
}

export type MessageKey = keyof typeof es

const en: Record<MessageKey, string> = {
  'files.add': 'Add files',
  'files.clear': 'Clear',
  'files.remove': 'Remove',
  'files.reveal': 'Show in folder',
  'files.count.one': '1 file',
  'files.count.many': '{n} files',
  'files.skipped.one': 'One file was not added. Livi opens PDF, JPG, PNG, WebP and text.',
  'files.skipped.many': '{n} files were not added. Livi opens PDF, JPG, PNG, WebP and text.',
  'drop.title': 'Drop your files here',
  'drop.body': 'PDF, JPG, PNG, WebP or text. Nothing leaves your computer.',
  'drop.over': 'Drop to add them',
  'kind.image': 'Image',
  'kind.pdf': 'PDF',
  'kind.text': 'Text',
  'picker.filter': 'PDF, images and text',
  'action.label': 'What to do with the images',
  'action.field': 'Action',
  'action.compress': 'Compress',
  'action.convert': 'Convert',
  'action.resize': 'Resize',
  'action.run.compress': 'Compress {n}',
  'action.run.convert': 'Convert {n}',
  'action.run.resize': 'Resize {n}',
  'action.images.one': '1 image',
  'action.images.many': '{n} images',
  'preset.label': 'Use for',
  'preset.whatsapp': 'For WhatsApp',
  'preset.mail': 'For email',
  'preset.web': 'For the web',
  'preset.weight': 'Just the weight',
  'format.label': 'Format',
  'size.label': 'Longest side',
  'describe.sameFormat': 'Same format',
  'describe.upTo': 'up to {n} px',
  'describe.sameSize': 'same size',
  'describe.keep': 'The original stays as it is.',
  'describe.lossless': 'PNG keeps every detail, but weighs more.',
  'progress.count': '{done} of {total}',
  'result.saved': 'Done. You saved {n}.',
  'result.grew': 'Done. The new files weigh {n} more.',
  'result.same': 'Done.',
  'result.unchanged': 'Already light',
  'result.reveal': 'Show results',
  'error.read': 'The file could not be read.',
  'error.unsupported': 'Livi does not open this format yet.',
  'error.decode': 'The image is damaged or incomplete.',
  'error.encode': 'It could not be converted.',
  'error.write': 'It could not be saved. Check that the folder allows writing.',
  'update.available': 'A new version is available: {n}',
  'update.install': 'Update',
  'update.installing': 'Updating…',
  'credit.by': 'Made by',
}

const messages = { es, en }

type Vars = number | string | Record<string, number | string>

export const systemLanguage = (): Lang =>
  navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'

export const translate = (lang: Lang) => (key: MessageKey, vars?: Vars) => {
  const text = messages[lang][key]
  if (vars === undefined) return text
  const values = typeof vars === 'object' ? vars : { n: vars }
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  )
}

export type Translate = ReturnType<typeof translate>

export const I18nContext = createContext(translate('es'))

export const useT = () => useContext(I18nContext)
