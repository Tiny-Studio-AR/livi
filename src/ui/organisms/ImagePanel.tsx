import { useT, type Translate } from '@/lib/i18n'
import {
  formatLabel,
  formats,
  imageActions,
  optionsFor,
  resizeSides,
  type CompressPreset,
  type ImageAction,
  type ImageChoice,
  type ImageOptions,
} from '@/lib/imageActions'
import { Button, ProgressBar, Segmented } from '@/ui/atoms'
import { OptionField } from '@/ui/molecules'

const presets: CompressPreset[] = ['whatsapp', 'mail', 'web', 'weight']

const describe = (options: ImageOptions, t: Translate) => {
  const format = options.format ? formatLabel(options.format) : t('describe.sameFormat')
  const size = options.maxSide ? t('describe.upTo', options.maxSide) : t('describe.sameSize')
  const lossless = options.format === 'png' ? ` ${t('describe.lossless')}` : ''
  return `${format}, ${size}.${lossless} ${t('describe.keep')}`
}

type ImagePanelProps = {
  choice: ImageChoice
  count: number
  running: boolean
  progress: { done: number; total: number }
  onAction: (action: ImageAction) => void
  onChoice: (choice: ImageChoice) => void
  onRun: () => void
}

export const ImagePanel = ({
  choice,
  count,
  running,
  progress,
  onAction,
  onChoice,
  onRun,
}: ImagePanelProps) => {
  const t = useT()
  const images = count === 1 ? t('action.images.one') : t('action.images.many', count)

  return (
    <section
      aria-label={t('action.label')}
      className="flex shrink-0 flex-col gap-3 border-t border-line bg-sidebar px-5 py-4"
    >
      <OptionField label={t('action.field')}>
        <Segmented
          label={t('action.label')}
          value={choice.action}
          options={imageActions.map((action) => ({ value: action, label: t(`action.${action}`) }))}
          onValueChange={onAction}
        />
      </OptionField>

      {choice.action === 'compress' && (
        <OptionField label={t('preset.label')}>
          <Segmented
            label={t('preset.label')}
            value={choice.preset}
            options={presets.map((preset) => ({ value: preset, label: t(`preset.${preset}`) }))}
            onValueChange={(preset) => onChoice({ action: 'compress', preset })}
          />
        </OptionField>
      )}
      {choice.action === 'convert' && (
        <OptionField label={t('format.label')}>
          <Segmented
            label={t('format.label')}
            value={choice.format}
            options={formats.map((format) => ({ value: format, label: formatLabel(format) }))}
            onValueChange={(format) => onChoice({ action: 'convert', format })}
          />
        </OptionField>
      )}
      {choice.action === 'resize' && (
        <OptionField label={t('size.label')}>
          <Segmented
            label={t('size.label')}
            value={String(choice.maxSide)}
            options={resizeSides.map((side) => ({ value: String(side), label: `${side} px` }))}
            onValueChange={(side) => onChoice({ action: 'resize', maxSide: Number(side) })}
          />
        </OptionField>
      )}

      <div className="flex min-h-8 items-center justify-between gap-4">
        <p className="m-0 min-w-0 text-[12px] text-text-soft">{describe(optionsFor(choice), t)}</p>
        {running ? (
          <div className="flex w-56 shrink-0 items-center gap-3">
            <ProgressBar
              value={progress.done}
              max={progress.total}
              label={t('progress.count', progress)}
            />
            <span className="shrink-0 text-[12px] text-text-soft tabular-nums">
              {t('progress.count', progress)}
            </span>
          </div>
        ) : (
          <Button variant="primary" onClick={onRun}>
            {t(`action.run.${choice.action}`, images)}
          </Button>
        )}
      </div>
    </section>
  )
}
