import type { Goal, Settings } from '@/lib/goals'
import { compressOptions, sideOf } from '@/lib/goals'
import type { Translate } from '@/lib/i18n'
import type { FileKind } from '@/lib/ipc'
import {
  convertTables,
  imagesToPdfs,
  joinFiles,
  processImages,
  processPdfs,
  toMarkdown,
  type Dest,
  type JobStart,
} from '@/lib/jobs'

/** Una tarea sobre los archivos de esos tipos, en el orden de la lista. */
export type Step = [kinds: FileKind[], start: JobStart]

const pdfConvert = (to: Settings['pdfTo'], t: Translate, dest: Dest): JobStart => {
  switch (to) {
    case 'split':
      return processPdfs({ kind: 'split' }, t('name.split'), dest)
    case 'markdown':
      return toMarkdown(t('name.convert'), dest)
    default:
      return processPdfs({ kind: 'images', format: to }, t('name.images'), dest)
  }
}

/** Las tareas de cada objetivo. Editar páginas y Editar texto no están: se guardan desde su propia vista.
 * Los archivos nuevos llevan en el nombre lo que se les hizo, en el idioma de la app;
 * el PDF de juntar puede llevar uno propio (`joinName`). Todo va a `dest`, la carpeta
 * elegida en Configuración, o al lado de cada original. */
export const stepsFor = (
  goal: Exclude<Goal, 'pages' | 'write'>,
  settings: Settings,
  t: Translate,
  dest: Dest,
  joinName?: string,
): Step[] => {
  switch (goal) {
    case 'shrink': {
      const name = t('name.shrink')
      return [
        [['image'], processImages(compressOptions(settings), name, dest, true)],
        [['pdf'], processPdfs({ kind: 'compress', level: settings.level }, name, dest)],
      ]
    }
    case 'join':
      return [[['image', 'pdf'], joinFiles(t('name.join'), dest, joinName)]]
    case 'convert': {
      const name = t('name.convert')
      const { format } = settings
      const images =
        format === 'pdf'
          ? imagesToPdfs(name, dest)
          : processImages({ format, quality: 85, maxSide: null }, name, dest)
      return [
        [['image'], images],
        [['pdf'], pdfConvert(settings.pdfTo, t, dest)],
        [['text'], toMarkdown(name, dest)],
        [['table'], convertTables(settings.tableTo, name, dest)],
      ]
    }
    case 'unmark':
      return [[['pdf'], processPdfs({ kind: 'unmark' }, t('name.unmark'), dest)]]
    case 'resize': {
      const side = sideOf(settings)
      const options = { format: null, quality: 90, maxSide: side }
      return [[['image'], processImages(options, `${side}px`, dest)]]
    }
  }
}
