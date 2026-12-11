import type { Goal, Settings } from '@/lib/goals'
import { compressPresets } from '@/lib/goals'
import type { FileKind } from '@/lib/ipc'
import { joinFiles, processImages, processPdfs, toMarkdown, type JobStart } from '@/lib/jobs'

/** Una tarea sobre los archivos de esos tipos, en el orden de la lista. */
export type Step = [kinds: FileKind[], start: JobStart]

const pdfConvert = (to: Settings['pdfTo']): JobStart => {
  switch (to) {
    case 'split':
      return processPdfs({ kind: 'split' })
    case 'markdown':
      return toMarkdown
    default:
      return processPdfs({ kind: 'images', format: to })
  }
}

/** Las tareas de cada objetivo. Páginas no está: se guarda desde su propia vista. */
export const stepsFor = (goal: Exclude<Goal, 'pages'>, settings: Settings): Step[] => {
  switch (goal) {
    case 'shrink':
      return [
        [['image'], processImages(compressPresets[settings.preset], true)],
        [['pdf'], processPdfs({ kind: 'compress', level: settings.level })],
      ]
    case 'join':
      return [[['image', 'pdf'], joinFiles]]
    case 'convert':
      return [
        [['image'], processImages({ format: settings.format, quality: 85, maxSide: null })],
        [['pdf'], pdfConvert(settings.pdfTo)],
        [['text'], toMarkdown],
      ]
    case 'resize':
      return [[['image'], processImages({ format: null, quality: 90, maxSide: settings.side })]]
  }
}
