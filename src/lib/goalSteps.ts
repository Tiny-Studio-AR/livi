import type { Goal, Settings } from '@/lib/goals'
import { compressPresets } from '@/lib/goals'
import type { Translate } from '@/lib/i18n'
import type { FileKind } from '@/lib/ipc'
import { joinFiles, processImages, processPdfs, toMarkdown, type JobStart } from '@/lib/jobs'

/** Una tarea sobre los archivos de esos tipos, en el orden de la lista. */
export type Step = [kinds: FileKind[], start: JobStart]

const pdfConvert = (to: Settings['pdfTo'], t: Translate): JobStart => {
  switch (to) {
    case 'split':
      return processPdfs({ kind: 'split' }, t('name.split'))
    case 'markdown':
      return toMarkdown(t('name.convert'))
    default:
      return processPdfs({ kind: 'images', format: to }, t('name.images'))
  }
}

/** Las tareas de cada objetivo. Páginas no está: se guarda desde su propia vista.
 * Los archivos nuevos llevan en el nombre lo que se les hizo, en el idioma de la app. */
export const stepsFor = (
  goal: Exclude<Goal, 'pages'>,
  settings: Settings,
  t: Translate,
): Step[] => {
  switch (goal) {
    case 'shrink': {
      const name = t('name.shrink')
      return [
        [['image'], processImages(compressPresets[settings.preset], name, true)],
        [['pdf'], processPdfs({ kind: 'compress', level: settings.level }, name)],
      ]
    }
    case 'join':
      return [[['image', 'pdf'], joinFiles(t('name.join'))]]
    case 'convert': {
      const name = t('name.convert')
      const options = { format: settings.format, quality: 85, maxSide: null }
      return [
        [['image'], processImages(options, name)],
        [['pdf'], pdfConvert(settings.pdfTo, t)],
        [['text'], toMarkdown(name)],
      ]
    }
    case 'resize': {
      const options = { format: null, quality: 90, maxSide: settings.side }
      return [[['image'], processImages(options, `${settings.side}px`)]]
    }
  }
}
