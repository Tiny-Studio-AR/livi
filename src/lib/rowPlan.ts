import { compressOptions, sideOf, touches, type Goal, type Settings } from './goals.ts'
import type { Translate } from './i18n.ts'
import type { FileKind } from './ipc.ts'
import type { ImageFormat } from './jobs.ts'

const names: Record<ImageFormat, string> = { jpg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF' }

/** Los formatos que Livi abre pero no escribe salen en otro aunque se pida el mismo. */
const fallback = (name: string) =>
  /\.hei[cf]$/i.test(name) ? 'JPG' : /\.(bmp|gif|tiff?)$/i.test(name) ? 'PNG' : null

export type RowPlan = { text: string; skipped: boolean }

/** Lo que le va a pasar a un archivo con lo elegido, dicho en su fila antes de hacerlo.
 * Si lo elegido no lo toca, dice por qué queda afuera. */
export const rowPlan = (
  goal: Goal,
  kind: FileKind,
  name: string,
  settings: Settings,
  t: Translate,
): RowPlan | null => {
  if (goal === 'pages') return null
  if (!touches(goal, kind)) {
    return goal === 'convert' ? null : { text: t(`plan.skip.${goal}`), skipped: true }
  }
  const plan = (text: string): RowPlan => ({ text, skipped: false })
  switch (goal) {
    case 'shrink': {
      if (kind === 'pdf') {
        return plan(
          t(settings.level === 'smallest' ? 'plan.shrink.pdfSmallest' : 'plan.shrink.pdf'),
        )
      }
      const { format } = compressOptions(settings)
      const out = format ? names[format] : fallback(name)
      return plan(out ? t('plan.shrink.image', out) : t('plan.shrink.imageSame'))
    }
    case 'join':
      return plan(t(kind === 'pdf' ? 'plan.join.pdf' : 'plan.join.image'))
    case 'convert':
      if (kind === 'image') return plan(t('plan.convert.to', names[settings.format]))
      if (kind === 'text' || settings.pdfTo === 'markdown') {
        return plan(t('plan.convert.to', 'Markdown (.md)'))
      }
      return plan(
        settings.pdfTo === 'split'
          ? t('plan.convert.split')
          : t('plan.convert.pages', names[settings.pdfTo]),
      )
    case 'resize':
      return plan(t('plan.resize', sideOf(settings)))
  }
}
