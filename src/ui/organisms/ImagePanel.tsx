import type { ReactNode } from 'react'
import { useT, type Translate } from '@/lib/i18n'
import {
  formatLabel,
  formats,
  makesPdf,
  imageActions,
  optionsFor,
  resizeSides,
  type CompressPreset,
  type ImageAction,
  type ImageChoice,
  type ImageOptions,
} from '@/lib/imageActions'
import { Segmented } from '@/ui/atoms'
import { OptionField } from '@/ui/molecules'
import { ActionPanel } from './ActionPanel'

const presets: CompressPreset[] = ['whatsapp', 'mail', 'web', 'weight']

const describe = (options: ImageOptions, t: Translate) => {
  const format = options.format ? formatLabel(options.format) : t('describe.sameFormat')
  const size = options.maxSide ? t('describe.upTo', options.maxSide) : t('describe.sameSize')
  const lossless = options.format === 'png' ? ` ${t('describe.lossless')}` : ''
  return `${format}, ${size}.${lossless} ${t('describe.keep')}`
}

type ImagePanelProps = {
  before?: ReactNode
  choice: ImageChoice
  count: number
  running: boolean
  progress: { done: number; total: number }
  onAction: (action: ImageAction) => void
  onChoice: (choice: ImageChoice) => void
  onRun: () => void
}

export const ImagePanel = ({
  before,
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
    <ActionPanel
      label={t('action.label')}
      summary={makesPdf(choice) ? t('describe.pdf') : describe(optionsFor(choice), t)}
      runLabel={t(`action.run.${choice.action}`, images)}
      running={running}
      progress={progress}
      onRun={onRun}
      fields={
        <>
          {before}
          <OptionField label={t('action.field')}>
            <Segmented
              label={t('action.label')}
              value={choice.action}
              options={imageActions.map((action) => ({
                value: action,
                label: t(`action.${action}`),
              }))}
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
        </>
      }
    />
  )
}
