export type ImageFormat = 'jpg' | 'png' | 'webp' | 'avif'

export type ImageOptions = {
  format: ImageFormat | null
  quality: number
  maxSide: number | null
}

export type CompressPreset = 'whatsapp' | 'mail' | 'web' | 'weight'

export type ImageChoice =
  | { action: 'compress'; preset: CompressPreset }
  | { action: 'convert'; format: ImageFormat }
  | { action: 'resize'; maxSide: number }

export type ImageAction = ImageChoice['action']

export const imageActions: ImageAction[] = ['compress', 'convert', 'resize']

export const compressPresets: Record<CompressPreset, ImageOptions> = {
  whatsapp: { format: 'jpg', quality: 75, maxSide: 1600 },
  mail: { format: 'jpg', quality: 70, maxSide: 1280 },
  web: { format: 'webp', quality: 80, maxSide: 1920 },
  weight: { format: null, quality: 80, maxSide: null },
}

export const formats: ImageFormat[] = ['jpg', 'png', 'webp', 'avif']

export const resizeSides = [3840, 1920, 1280, 800] as const

export const defaultChoice: Record<ImageAction, ImageChoice> = {
  compress: { action: 'compress', preset: 'whatsapp' },
  convert: { action: 'convert', format: 'webp' },
  resize: { action: 'resize', maxSide: 1920 },
}

export const optionsFor = (choice: ImageChoice): ImageOptions => {
  switch (choice.action) {
    case 'compress':
      return compressPresets[choice.preset]
    case 'convert':
      return { format: choice.format, quality: 85, maxSide: null }
    case 'resize':
      return { format: null, quality: 90, maxSide: choice.maxSide }
  }
}

export const formatLabel = (format: ImageFormat) =>
  format === 'webp' ? 'WebP' : format.toUpperCase()
