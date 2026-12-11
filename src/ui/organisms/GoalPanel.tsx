import type { ReactNode } from 'react'
import {
  canRun,
  compressOptions,
  formatLabel,
  formats,
  levels,
  pdfTargets,
  presets,
  qualityRange,
  sideOf,
  sides,
  touches,
  type Counts,
  type Goal,
  type Settings,
  type Side,
} from '@/lib/goals'
import { useT, type Translate } from '@/lib/i18n'
import type { FileKind } from '@/lib/ipc'
import type { ImageFormat } from '@/lib/jobs'
import { Segmented, Select, Slider, TextField } from '@/ui/atoms'
import { OptionField, PixelField } from '@/ui/molecules'
import { ActionPanel, type ActionResult } from './ActionPanel'

const kinds: FileKind[] = ['image', 'pdf', 'text']

/** Hay imágenes en un formato que Livi abre pero no escribe, y en qué salen. */
export type Turns = { png: boolean; jpg: boolean }

/** "2 imágenes y 1 PDF": los archivos que el objetivo va a tocar. */
const naming = (goal: Goal, counts: Counts, t: Translate) => {
  const parts = kinds
    .filter((kind) => touches(goal, kind) && counts[kind] > 0)
    .map((kind) =>
      counts[kind] === 1 ? t(`count.${kind}.one`) : t(`count.${kind}.many`, counts[kind]),
    )
  if (parts.length < 2) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} ${t('list.and')} ${parts[parts.length - 1]}`
}

/** Qué va a pasar, en palabras, con lo elegido. */
const describe = (goal: Goal, counts: Counts, settings: Settings, turns: Turns, t: Translate) => {
  const parts: string[] = []
  const turned = () => {
    if (turns.png) parts.push(t('describe.asPng'))
    if (turns.jpg) parts.push(t('describe.asJpg'))
  }
  switch (goal) {
    case 'shrink':
      if (counts.image) parts.push(t(`describe.preset.${settings.preset}`))
      if (counts.image && compressOptions(settings).format === null) turned()
      if (counts.pdf) parts.push(t(`describe.level.${settings.level}`))
      parts.push(t('describe.keep'))
      break
    case 'join':
      if (!canRun(goal, counts)) return t('describe.join.needs')
      parts.push(t('describe.join'))
      if (counts.image) parts.push(t('describe.join.images'))
      if (counts.image + counts.pdf > 1) parts.push(t('describe.reorder'))
      break
    case 'convert':
      if (counts.image) parts.push(t(`describe.format.${settings.format}`))
      if (counts.pdf) parts.push(t(`describe.pdfTo.${settings.pdfTo}`))
      if (counts.text) parts.push(t('describe.text'))
      // Con un solo tipo de archivo hay lugar para decir dónde queda.
      if (parts.length === 1) parts.push(t('describe.keep'))
      break
    case 'resize':
      parts.push(t('describe.resize', sideOf(settings)))
      turned()
      parts.push(t('describe.keep'))
      break
    case 'pages':
      break
  }
  return parts.join(' ')
}

type GoalPanelProps = {
  /** Lo que se puede hacer con los archivos de la lista. */
  goals: Goal[]
  goal: Goal
  counts: Counts
  settings: Settings
  turns: Turns
  /** El nombre del PDF al juntar: lo escrito y el que lleva si no se escribe nada. */
  join: { name: string; fallback: string; onName: (name: string) => void }
  running: boolean
  progress: { done: number; total: number }
  /** Páginas trae su propio resumen, su estado y el selector de PDF. */
  pages?: { summary: string; ready: boolean; field?: ReactNode }
  result?: ActionResult | null
  onGoal: (goal: Goal) => void
  onSettings: (settings: Settings) => void
  onRun: () => void
  onCancel?: () => void
}

/** Un solo panel: primero qué se quiere lograr, después lo que hace falta elegir
 * para cada tipo de archivo que haya en la lista. */
export const GoalPanel = ({
  goals,
  goal,
  counts,
  settings,
  turns,
  join,
  running,
  progress,
  pages,
  result,
  onGoal,
  onSettings,
  onRun,
  onCancel,
}: GoalPanelProps) => {
  const t = useT()
  const ready = pages ? pages.ready : canRun(goal, counts)
  const runLabel = pages
    ? t('run.pages')
    : ready
      ? t(`run.${goal}`, naming(goal, counts, t))
      : t(`goal.${goal}`)
  const { custom } = settings
  const setCustom = (next: Partial<Settings['custom']>) =>
    onSettings({ ...settings, custom: { ...custom, ...next } })

  return (
    <ActionPanel
      label={t('goal.label')}
      summary={pages ? pages.summary : describe(goal, counts, settings, turns, t)}
      runLabel={runLabel}
      running={running}
      progress={pages ? undefined : progress}
      busyLabel={t('pages.saving')}
      disabled={!ready}
      result={result}
      onRun={onRun}
      onCancel={pages ? undefined : onCancel}
      fields={
        <>
          {goals.length > 1 && (
            <div className="col-span-2 min-w-0">
              <Segmented
                label={t('goal.label')}
                value={goal}
                options={goals.map((option) => ({ value: option, label: t(`goal.${option}`) }))}
                onValueChange={onGoal}
              />
            </div>
          )}
          {goal === 'shrink' && counts.image > 0 && (
            <OptionField label={t('field.images')}>
              <Segmented
                label={t('field.images')}
                value={settings.preset}
                options={presets.map((preset) => ({ value: preset, label: t(`preset.${preset}`) }))}
                onValueChange={(preset) => onSettings({ ...settings, preset })}
              />
            </OptionField>
          )}
          {goal === 'shrink' && counts.image > 0 && settings.preset === 'custom' && (
            <OptionField label={t('field.custom')}>
              <div className="flex min-w-0 items-center gap-4">
                <div className="w-44 shrink-0">
                  <Select<ImageFormat | 'same'>
                    label={t('custom.format')}
                    value={custom.format ?? 'same'}
                    options={[
                      { value: 'same', label: t('custom.sameFormat') },
                      ...formats.map((format) => ({ value: format, label: formatLabel(format) })),
                    ]}
                    onValueChange={(format) =>
                      setCustom({ format: format === 'same' ? null : format })
                    }
                  />
                </div>
                {/* PNG no pierde calidad: no hay nada que regular. */}
                <div className="flex min-w-0 flex-1 items-center gap-3 text-[13px] text-text-muted">
                  <span className="shrink-0">{t('custom.quality')}</span>
                  <Slider
                    label={t('custom.quality')}
                    value={custom.quality}
                    min={qualityRange.min}
                    max={qualityRange.max}
                    step={5}
                    disabled={custom.format === 'png'}
                    onValueChange={(quality) => setCustom({ quality })}
                  />
                  <span className="w-6 shrink-0 text-right text-text tabular-nums">
                    {custom.format === 'png' ? 100 : custom.quality}
                  </span>
                </div>
                <PixelField
                  className="w-40 shrink-0"
                  label={t('custom.side')}
                  placeholder={t('custom.side')}
                  optional
                  value={custom.maxSide}
                  onValueChange={(maxSide) => setCustom({ maxSide })}
                />
              </div>
            </OptionField>
          )}
          {goal === 'shrink' && counts.pdf > 0 && (
            <OptionField label={t('field.pdf')}>
              <Segmented
                label={t('field.pdf')}
                value={settings.level}
                options={levels.map((level) => ({ value: level, label: t(`level.${level}`) }))}
                onValueChange={(level) => onSettings({ ...settings, level })}
              />
            </OptionField>
          )}
          {goal === 'convert' && counts.image > 0 && (
            <OptionField label={t('field.imagesTo')}>
              <Segmented
                label={t('field.imagesTo')}
                value={settings.format}
                options={formats.map((format) => ({ value: format, label: formatLabel(format) }))}
                onValueChange={(format) => onSettings({ ...settings, format })}
              />
            </OptionField>
          )}
          {goal === 'convert' && counts.pdf > 0 && (
            <OptionField label={t('field.pdfTo')}>
              <Segmented
                label={t('field.pdfTo')}
                value={settings.pdfTo}
                options={pdfTargets.map((to) => ({ value: to, label: t(`pdfTo.${to}`) }))}
                onValueChange={(pdfTo) => onSettings({ ...settings, pdfTo })}
              />
            </OptionField>
          )}
          {goal === 'join' && ready && (
            <OptionField label={t('field.name')}>
              <TextField
                className="max-w-md"
                label={t('field.name')}
                value={join.name}
                placeholder={join.fallback}
                unit=".pdf"
                maxLength={120}
                onValueChange={join.onName}
              />
            </OptionField>
          )}
          {goal === 'resize' && (
            <OptionField label={t('field.size')}>
              <Segmented
                label={t('field.size')}
                value={String(settings.side)}
                options={[...sides, 'custom' as const].map((side) => ({
                  value: String(side),
                  label: t(`size.${side}`),
                }))}
                onValueChange={(side) =>
                  onSettings({
                    ...settings,
                    side: side === 'custom' ? side : (Number(side) as Side),
                  })
                }
              />
            </OptionField>
          )}
          {goal === 'resize' && settings.side === 'custom' && (
            <OptionField label={t('custom.side')}>
              <PixelField
                className="w-40"
                label={t('custom.side')}
                value={settings.customSide}
                onValueChange={(side) => side && onSettings({ ...settings, customSide: side })}
              />
            </OptionField>
          )}
          {pages?.field}
        </>
      }
    />
  )
}
