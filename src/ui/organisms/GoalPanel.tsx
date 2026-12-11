import { useEffect, useRef, type ReactNode } from 'react'
import {
  canRun,
  compressOptions,
  formatLabel,
  formats,
  levels,
  pdfTargets,
  presets,
  qualityRange,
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
import { ChoiceList, Select, Slider, TextField } from '@/ui/atoms'
import { PixelField } from '@/ui/molecules'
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

/** Lo que las opciones no dicen: qué cambia de formato y dónde queda lo nuevo. */
const describe = (
  goal: Goal,
  counts: Counts,
  settings: Settings,
  turns: Turns,
  folder: string | undefined,
  t: Translate,
) => {
  const parts: string[] = []
  const keep = folder ? t('describe.keepIn', folder) : t('describe.keep')
  const turned = () => {
    if (turns.png) parts.push(t('describe.asPng'))
    if (turns.jpg) parts.push(t('describe.asJpg'))
  }
  switch (goal) {
    case 'shrink':
      if (counts.image && compressOptions(settings).format === null) turned()
      parts.push(keep)
      break
    case 'join':
      if (!canRun(goal, counts)) return t('describe.join.needs')
      parts.push(folder ? t('describe.joinIn', folder) : t('describe.join'))
      if (counts.image) parts.push(t('describe.join.images'))
      if (counts.image + counts.pdf > 1) parts.push(t('describe.reorder'))
      break
    case 'convert':
      if (counts.text) parts.push(t('describe.text'))
      parts.push(keep)
      break
    case 'resize':
      parts.push(t('describe.resize.note'))
      turned()
      parts.push(keep)
      break
    case 'pages':
      break
  }
  return parts.join(' ')
}

/** Lo que aparece al elegir una opción se acerca solo, por si quedó debajo del borde. */
const Reveal = ({ on, children }: { on: string | boolean; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (on) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [on])
  return (
    <div ref={ref} className="scroll-my-4">
      {children}
    </div>
  )
}

const Step = ({
  number,
  title,
  children,
}: {
  number?: number
  title: string
  children: ReactNode
}) => (
  <section className="flex flex-col gap-2">
    <h2 className="m-0 px-2.5 text-[15px] font-medium text-text">
      {number ? `${number}. ${title}` : title}
    </h2>
    {children}
  </section>
)

/** Un grupo de opciones para un tipo de archivo. El nombre va cuando hay más de un grupo. */
const Group = ({ label, children }: { label?: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1">
    {label && <h3 className="m-0 px-2.5 text-[13px] font-medium text-text-soft">{label}</h3>}
    {children}
  </div>
)

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="contents">
    <span className="text-[13px] text-text-soft">{label}</span>
    <div className="min-w-0">{children}</div>
  </div>
)

type GoalPanelProps = {
  /** Lo que se puede hacer con los archivos de la lista. */
  goals: Goal[]
  goal: Goal
  counts: Counts
  settings: Settings
  turns: Turns
  /** El nombre de la carpeta donde va todo lo nuevo, si se eligió una en Configuración. */
  folder?: string
  /** El nombre del PDF al juntar: lo escrito y el que lleva si no se escribe nada. */
  join: { name: string; fallback: string; onName: (name: string) => void }
  running: boolean
  progress: { done: number; total: number }
  /** Editar páginas trae su propio paso, su resumen y su estado. */
  pages?: { summary: string; ready: boolean; step: ReactNode }
  result?: ActionResult | null
  onGoal: (goal: Goal) => void
  onSettings: (settings: Settings) => void
  onRun: () => void
  onCancel?: () => void
}

/** La columna de la derecha, en dos pasos: qué se quiere lograr y cómo, con lo que
 * hace falta elegir para cada tipo de archivo de la lista. Abajo, el botón. */
export const GoalPanel = ({
  goals,
  goal,
  counts,
  settings,
  turns,
  folder,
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
  // Con imágenes y PDF a la vez, cada grupo dice de quién son sus opciones.
  const mixed = counts.image > 0 && counts.pdf > 0

  const how = (): ReactNode => {
    switch (goal) {
      case 'shrink':
        return (
          <>
            {counts.image > 0 && (
              <Group label={mixed ? t('field.images') : undefined}>
                <ChoiceList
                  label={t('field.images')}
                  value={settings.preset}
                  options={presets.map((preset) => ({
                    value: preset,
                    label: t(`preset.${preset}`),
                    hint: t(`hint.preset.${preset}`),
                  }))}
                  onValueChange={(preset) => onSettings({ ...settings, preset })}
                />
                <Reveal on={settings.preset === 'custom'}>
                  {settings.preset === 'custom' && (
                    <div className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-1 pr-2.5 pl-[2.375rem]">
                      <Field label={t('custom.format')}>
                        <Select<ImageFormat | 'same'>
                          label={t('custom.format')}
                          value={custom.format ?? 'same'}
                          options={[
                            { value: 'same', label: t('custom.sameFormat') },
                            ...formats.map((format) => ({
                              value: format,
                              label: formatLabel(format),
                            })),
                          ]}
                          onValueChange={(format) =>
                            setCustom({ format: format === 'same' ? null : format })
                          }
                        />
                      </Field>
                      {/* PNG no pierde calidad: no hay nada que regular. */}
                      <Field label={t('custom.quality')}>
                        <div className="flex items-center gap-3">
                          <Slider
                            label={t('custom.quality')}
                            value={custom.quality}
                            min={qualityRange.min}
                            max={qualityRange.max}
                            step={5}
                            disabled={custom.format === 'png'}
                            onValueChange={(quality) => setCustom({ quality })}
                          />
                          <span className="w-7 shrink-0 text-right text-[13px] text-text tabular-nums">
                            {custom.format === 'png' ? 100 : custom.quality}
                          </span>
                        </div>
                      </Field>
                      <Field label={t('custom.side')}>
                        <PixelField
                          label={t('custom.side')}
                          placeholder={t('custom.sideNone')}
                          optional
                          value={custom.maxSide}
                          onValueChange={(maxSide) => setCustom({ maxSide })}
                        />
                      </Field>
                    </div>
                  )}
                </Reveal>
              </Group>
            )}
            {counts.pdf > 0 && (
              <Group label={mixed ? t('field.pdf') : undefined}>
                <ChoiceList
                  label={t('field.pdf')}
                  value={settings.level}
                  options={levels.map((level) => ({
                    value: level,
                    label: t(`level.${level}`),
                    hint: t(`hint.level.${level}`),
                  }))}
                  onValueChange={(level) => onSettings({ ...settings, level })}
                />
              </Group>
            )}
          </>
        )
      case 'join':
        return ready ? (
          <div className="px-2.5">
            <TextField
              label={t('field.namePdf')}
              value={join.name}
              placeholder={join.fallback}
              unit=".pdf"
              maxLength={120}
              onValueChange={join.onName}
            />
          </div>
        ) : null
      case 'convert':
        if (!counts.image && !counts.pdf) return null
        return (
          <>
            {counts.image > 0 && (
              <Group label={t('field.imagesTo')}>
                <ChoiceList
                  label={t('field.imagesTo')}
                  value={settings.format}
                  options={formats.map((format) => ({
                    value: format,
                    label: formatLabel(format),
                    hint: t(`hint.format.${format}`),
                  }))}
                  onValueChange={(format) => onSettings({ ...settings, format })}
                />
              </Group>
            )}
            {counts.pdf > 0 && (
              <Group label={t('field.pdfTo')}>
                <ChoiceList
                  label={t('field.pdfTo')}
                  value={settings.pdfTo}
                  options={pdfTargets.map((to) => ({
                    value: to,
                    label: t(`pdfTo.${to}`),
                    hint: t(`hint.pdfTo.${to}`),
                  }))}
                  onValueChange={(pdfTo) => onSettings({ ...settings, pdfTo })}
                />
              </Group>
            )}
          </>
        )
      case 'resize':
        return (
          <Group>
            <ChoiceList
              label={t('step.resize')}
              value={String(settings.side)}
              options={[...sides, 'custom' as const].map((side) => ({
                value: String(side),
                label: t(`size.${side}`),
                hint: t(`hint.size.${side}`),
              }))}
              onValueChange={(side) =>
                onSettings({
                  ...settings,
                  side: side === 'custom' ? side : (Number(side) as Side),
                })
              }
            />
            <Reveal on={settings.side === 'custom'}>
              {settings.side === 'custom' && (
                <div className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-3 py-1 pr-2.5 pl-[2.375rem]">
                  <Field label={t('custom.side')}>
                    <PixelField
                      label={t('custom.side')}
                      value={settings.customSide}
                      onValueChange={(side) =>
                        side && onSettings({ ...settings, customSide: side })
                      }
                    />
                  </Field>
                </div>
              )}
            </Reveal>
          </Group>
        )
      case 'pages':
        return pages?.step ?? null
    }
  }
  const second = how()

  return (
    <section aria-label={t('goal.label')} className="flex min-h-0 flex-1 flex-col">
      {/* Mientras corre una tarea, las opciones quedan quietas. */}
      <fieldset
        disabled={running}
        className="m-0 flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-y-auto border-0 px-2.5 pt-5 pb-6"
      >
        <Step number={second ? 1 : undefined} title={t('step.goal')}>
          <ChoiceList
            label={t('step.goal')}
            value={goal}
            options={goals.map((option) => ({
              value: option,
              label: t(`goal.${option}`),
              hint: t(`hint.goal.${option}`),
            }))}
            onValueChange={onGoal}
          />
        </Step>
        {second && (
          <Reveal on={goal}>
            <Step number={2} title={t(`step.${goal}`)}>
              <div className="flex flex-col gap-4">{second}</div>
            </Step>
          </Reveal>
        )}
      </fieldset>
      <ActionPanel
        summary={pages ? pages.summary : describe(goal, counts, settings, turns, folder, t)}
        runLabel={runLabel}
        running={running}
        progress={pages ? undefined : progress}
        busyLabel={t('pages.saving')}
        disabled={!ready}
        result={result}
        onRun={onRun}
        onCancel={pages ? undefined : onCancel}
      />
    </section>
  )
}
