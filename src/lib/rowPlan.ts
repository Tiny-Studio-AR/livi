import {
  compressOptions,
  fallbackFormat,
  formatLabel,
  formatOf,
  sideOf,
  touches,
  type Goal,
  type Settings,
} from './goals.ts'
import type { Translate } from './i18n.ts'
import type { FileKind } from './ipc.ts'

/** Lo que le va a pasar a un archivo con lo elegido, dicho en su fila antes de hacerlo.
 * Si lo elegido no lo toca, dice por qué queda afuera. Promete solo lo que el motor
 * hace seguro: al comprimir, un formato nuevo vale si el archivo queda más liviano. */
export const rowPlan = (
  goal: Goal,
  kind: FileKind,
  name: string,
  settings: Settings,
  t: Translate,
): string | null => {
  if (goal === 'pages' || goal === 'write') return null
  if (!touches(goal, kind)) return goal === 'convert' ? null : t(`plan.skip.${goal}`)
  const own = formatOf(name)
  // En qué sale una imagen que conserva su formato: el suyo, o el que lo reemplaza.
  const kept = own ?? fallbackFormat(name)
  switch (goal) {
    case 'shrink': {
      if (kind === 'pdf') {
        return t(settings.level === 'smallest' ? 'plan.shrink.pdfSmallest' : 'plan.shrink.pdf')
      }
      const { format, maxSide } = compressOptions(settings)
      const sized = (text: string) => (maxSide ? text + t('plan.upTo', maxSide) : text)
      if (!format) {
        return sized(own ? t('plan.shrink.imageSame') : t('plan.shrink.image', formatLabel(kept)))
      }
      if (format === own) return sized(t('plan.shrink.keeps'))
      if (format === kept) return sized(t('plan.shrink.image', formatLabel(format)))
      // Sin formato propio que conservar, la otra salida es el que lo reemplaza.
      if (!own) {
        return sized(t('plan.shrink.either', { a: formatLabel(format), b: formatLabel(kept) }))
      }
      return sized(t('plan.shrink.lighter', formatLabel(format)))
    }
    case 'join':
      return t(kind === 'pdf' ? 'plan.join.pdf' : 'plan.join.image')
    case 'convert':
      if (kind === 'image') {
        if (settings.format === 'pdf') return t('plan.convert.pdf')
        const label = formatLabel(settings.format)
        return t(settings.format === own ? 'plan.convert.same' : 'plan.convert.to', label)
      }
      if (kind === 'text') {
        return t(/\.md$/i.test(name) ? 'result.alreadyMarkdown' : 'plan.convert.text')
      }
      if (kind === 'table') return t(`plan.table.${settings.tableTo}`)
      if (settings.pdfTo === 'markdown') return t('plan.convert.text')
      return settings.pdfTo === 'split'
        ? t('plan.convert.split')
        : t('plan.convert.pages', formatLabel(settings.pdfTo))
    case 'unmark':
      return t('plan.unmark')
    case 'resize': {
      const n = sideOf(settings)
      return own ? t('plan.resize', n) : t('plan.resize.as', { n, format: formatLabel(kept) })
    }
  }
}
