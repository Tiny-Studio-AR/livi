import { createContext, useContext } from 'react'

export type Lang = 'es' | 'en'

const es = {
  'files.add': 'Agregar archivos',
  'files.clear': 'Vaciar',
  'files.remove': 'Quitar',
  'files.count.one': '1 archivo',
  'files.count.many': '{n} archivos',
  'files.skipped.one': 'Un archivo no se agregó. Livi abre PDF, imágenes y texto.',
  'files.skipped.many': '{n} archivos no se agregaron. Livi abre PDF, imágenes y texto.',
  'drop.title': 'Arrastrá tus archivos acá',
  'drop.body': 'PDF, JPG, PNG, WebP, AVIF o texto. Nada sale de tu compu.',
  'drop.over': 'Soltá para agregarlos',
  'kind.image': 'Imagen',
  'kind.pdf': 'PDF',
  'kind.text': 'Texto',
  'picker.filter': 'PDF, imágenes y texto',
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
  'files.count.one': '1 file',
  'files.count.many': '{n} files',
  'files.skipped.one': 'One file was not added. Livi opens PDF, images and text.',
  'files.skipped.many': '{n} files were not added. Livi opens PDF, images and text.',
  'drop.title': 'Drop your files here',
  'drop.body': 'PDF, JPG, PNG, WebP, AVIF or text. Nothing leaves your computer.',
  'drop.over': 'Drop to add them',
  'kind.image': 'Image',
  'kind.pdf': 'PDF',
  'kind.text': 'Text',
  'picker.filter': 'PDF, images and text',
  'update.available': 'A new version is available: {n}',
  'update.install': 'Update',
  'update.installing': 'Updating…',
  'credit.by': 'Made by',
}

const messages = { es, en }

export const systemLanguage = (): Lang =>
  navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'

export const translate = (lang: Lang) => (key: MessageKey, n?: number | string) =>
  n === undefined ? messages[lang][key] : messages[lang][key].replace('{n}', String(n))

export const I18nContext = createContext(translate('es'))

export const useT = () => useContext(I18nContext)
