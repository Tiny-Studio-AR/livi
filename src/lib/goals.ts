import type { FileKind } from './ipc.ts'
import type { ImageFormat, ImageOptions, PdfLevel } from './jobs.ts'

/** Lo que la persona quiere lograr. Livi resuelve qué hacer con cada tipo de archivo. */
export type Goal = 'shrink' | 'join' | 'convert' | 'resize' | 'pages'

export type CompressPreset = 'whatsapp' | 'mail' | 'web' | 'weight'

/** A qué pasa un PDF: sus páginas como imágenes, su texto, o un PDF por página. */
export type PdfTarget = 'jpg' | 'png' | 'markdown' | 'split'

export const sides = [800, 1280, 1920, 3840] as const

export type Side = (typeof sides)[number]

/** Lo elegido para cada objetivo. Cambiar de objetivo no lo pierde. */
export type Settings = {
  preset: CompressPreset
  level: PdfLevel
  format: ImageFormat
  pdfTo: PdfTarget
  side: Side
}

export const defaultSettings: Settings = {
  preset: 'whatsapp',
  level: 'balanced',
  format: 'jpg',
  pdfTo: 'jpg',
  side: 1920,
}

export const presets: CompressPreset[] = ['whatsapp', 'mail', 'web', 'weight']

export const levels: PdfLevel[] = ['balanced', 'smallest']

export const formats: ImageFormat[] = ['jpg', 'png', 'webp', 'avif']

export const pdfTargets: PdfTarget[] = ['jpg', 'png', 'markdown', 'split']

export const compressPresets: Record<CompressPreset, ImageOptions> = {
  whatsapp: { format: 'jpg', quality: 75, maxSide: 1600 },
  mail: { format: 'jpg', quality: 70, maxSide: 1280 },
  web: { format: 'webp', quality: 80, maxSide: 1920 },
  weight: { format: null, quality: 80, maxSide: null },
}

export const formatLabel = (format: ImageFormat) =>
  format === 'webp' ? 'WebP' : format.toUpperCase()

/** Cuántos archivos hay de cada tipo. */
export type Counts = Record<FileKind, number>

const order: Goal[] = ['shrink', 'join', 'convert', 'resize', 'pages']

const kindsOf: Record<Goal, FileKind[]> = {
  shrink: ['image', 'pdf'],
  join: ['image', 'pdf'],
  convert: ['image', 'pdf', 'text'],
  resize: ['image'],
  pages: ['pdf'],
}

/** Si el objetivo hace algo con ese tipo de archivo. */
export const touches = (goal: Goal, kind: FileKind) => kindsOf[goal].includes(kind)

/** Lo que se puede hacer con lo que hay en la lista, en el orden en que se ofrece. */
export const goalsFor = (counts: Counts) =>
  order.filter((goal) => kindsOf[goal].some((kind) => counts[kind] > 0))

/** Juntar necesita dos archivos, o una imagen sola para pasarla a PDF. */
export const canRun = (goal: Goal, counts: Counts) =>
  goal === 'join'
    ? counts.image + counts.pdf >= 2 || counts.image >= 1
    : kindsOf[goal].some((kind) => counts[kind] > 0)
