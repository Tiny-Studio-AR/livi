import type { FileKind } from './ipc.ts'
import type { ImageFormat, ImageOptions, PdfLevel } from './jobs.ts'

/** Lo que la persona quiere lograr. Livi resuelve qué hacer con cada tipo de archivo. */
export type Goal = 'shrink' | 'join' | 'convert' | 'resize' | 'pages' | 'write' | 'unmark'

/** `custom` es "Ajustar": formato, calidad y tamaño elegidos a mano. */
export type CompressPreset = 'whatsapp' | 'mail' | 'web' | 'weight' | 'custom'

/** A qué pasa una imagen: otro formato, o un PDF de una página. */
export type ImageTarget = ImageFormat | 'pdf'

/** A qué pasa un PDF: sus páginas como imágenes, su texto, o un PDF por página. */
export type PdfTarget = 'jpg' | 'png' | 'markdown' | 'split'

/** A qué pasa una tabla (CSV, TSV). */
export type TableTarget = 'xlsx' | 'pdf' | 'markdown'

export const sides = [800, 1280, 1920, 3840] as const

export type Side = (typeof sides)[number]

/** Lo elegido para cada objetivo. Cambiar de objetivo no lo pierde. */
export type Settings = {
  preset: CompressPreset
  level: PdfLevel
  /** Lo que vale cuando el preajuste es `custom`. */
  custom: ImageOptions
  /** A qué pasan las imágenes al cambiar formato. */
  format: ImageTarget
  pdfTo: PdfTarget
  tableTo: TableTarget
  side: Side | 'custom'
  /** El lado más largo cuando el tamaño es `custom`. */
  customSide: number
}

export const defaultSettings: Settings = {
  preset: 'whatsapp',
  level: 'balanced',
  custom: { format: null, quality: 80, maxSide: null },
  format: 'jpg',
  pdfTo: 'jpg',
  tableTo: 'xlsx',
  side: 1920,
  customSide: 1600,
}

export const presets: CompressPreset[] = ['whatsapp', 'mail', 'web', 'weight', 'custom']

/** Debajo de 30 la imagen ya se ve rota; no se ofrece. */
export const qualityRange = { min: 30, max: 100 } as const

export const sideRange = { min: 16, max: 20000 } as const

export const levels: PdfLevel[] = ['balanced', 'smallest']

export const formats: ImageFormat[] = ['jpg', 'png', 'webp', 'avif']

export const imageTargets: ImageTarget[] = ['jpg', 'png', 'pdf', 'webp', 'avif']

export const pdfTargets: PdfTarget[] = ['jpg', 'png', 'markdown', 'split']

export const tableTargets: TableTarget[] = ['xlsx', 'pdf', 'markdown']

export const compressPresets: Record<Exclude<CompressPreset, 'custom'>, ImageOptions> = {
  whatsapp: { format: 'jpg', quality: 75, maxSide: 1600 },
  mail: { format: 'jpg', quality: 70, maxSide: 1280 },
  web: { format: 'webp', quality: 80, maxSide: 1920 },
  weight: { format: null, quality: 80, maxSide: null },
}

/** Cómo se comprimen las imágenes con lo elegido. */
export const compressOptions = (settings: Settings): ImageOptions =>
  settings.preset === 'custom' ? settings.custom : compressPresets[settings.preset]

/** El lado más largo al cambiar tamaño, en píxeles. */
export const sideOf = (settings: Settings) =>
  settings.side === 'custom' ? settings.customSide : settings.side

const within = (value: unknown, range: { min: number; max: number }): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= range.min && value <= range.max

/** Lo elegido la vez anterior, tal como quedó guardado. Lo que no se reconoce
 * (otra versión, un dato roto) vuelve a lo de siempre. */
export const restore = (saved: unknown): Settings => {
  if (typeof saved !== 'object' || saved === null) return defaultSettings
  const raw = saved as Record<string, unknown>
  const custom = (typeof raw.custom === 'object' && raw.custom) || {}
  const { format, quality, maxSide } = custom as Record<string, unknown>
  const pick = <T>(value: unknown, known: readonly T[], fallback: T) =>
    known.includes(value as T) ? (value as T) : fallback
  return {
    preset: pick(raw.preset, presets, defaultSettings.preset),
    level: pick(raw.level, levels, defaultSettings.level),
    custom: {
      format: pick(format, formats, null),
      quality: within(quality, qualityRange) ? quality : defaultSettings.custom.quality,
      maxSide: within(maxSide, sideRange) ? maxSide : null,
    },
    format: pick(raw.format, imageTargets, defaultSettings.format),
    pdfTo: pick(raw.pdfTo, pdfTargets, defaultSettings.pdfTo),
    tableTo: pick(raw.tableTo, tableTargets, defaultSettings.tableTo),
    side: pick(raw.side, [...sides, 'custom' as const], defaultSettings.side),
    customSide: within(raw.customSide, sideRange) ? raw.customSide : defaultSettings.customSide,
  }
}

export const formatLabel = (format: ImageTarget) =>
  format === 'webp' ? 'WebP' : format.toUpperCase()

/** El formato de una imagen que Livi sabe escribir, por su extensión. */
export const formatOf = (name: string): ImageFormat | null => {
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  if (['jpg', 'jpeg', 'jfif', 'jpe'].includes(extension)) return 'jpg'
  return formats.find((format) => format === extension) ?? null
}

/** Los formatos que Livi abre pero no escribe salen en otro: las fotos HEIC en JPG y
 * el resto (BMP, GIF, TIFF) en PNG, que no pierde calidad. */
export const fallbackFormat = (name: string): ImageFormat =>
  /\.hei[cf]$/i.test(name) ? 'jpg' : 'png'

/** Los tipos de archivo, en el orden en que se nombran. */
export const fileKinds: FileKind[] = ['image', 'pdf', 'text', 'table']

/** Cuántos archivos hay de cada tipo. */
export type Counts = Record<FileKind, number>

const order: Goal[] = ['shrink', 'join', 'convert', 'resize', 'pages', 'write', 'unmark']

const kindsOf: Record<Goal, FileKind[]> = {
  shrink: ['image', 'pdf'],
  join: ['image', 'pdf'],
  convert: ['image', 'pdf', 'text', 'table'],
  resize: ['image'],
  pages: ['pdf'],
  write: ['pdf'],
  unmark: ['pdf'],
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
