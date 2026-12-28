import { useEffect, useRef, type ReactNode } from 'react'
import {
  canRun,
  fileKinds,
  formatLabel,
  formats,
  imageTargets,
  levels,
  pdfTargets,
  presets,
  qualityRange,
  sides,
  tableTargets,
  touches,
  type Counts,
  type Goal,
  type Settings,
  type Side,
} from '@/lib/goals'
import { useT, type Translate } from '@/lib/i18n'
import type { ImageFormat } from '@/lib/jobs'
import { ChoiceList, Segmented, Select, Slider, TextField } from '@/ui/atoms'
import { PixelField } from '@/ui/molecules'
import { ActionPanel, type ActionResult } from './ActionPanel'

/** El alto de ventana hasta el que las opciones guardan su explicación: las del tercer
 * paso antes, para que entren sin correr la columna en la ventana de siempre. */
const GOAL_FOLDS = 680
const STEP_FOLDS = 760
/** Con imágenes y PDF a la vez hay dos grupos de opciones: hasta este alto de ventana las
 * explicaciones de lo no elegido van al globito, para que todo entre sin correr la columna. */
const MIXED_FOLDS = 1000

/** "2 imágenes y 1 PDF": los archivos que el objetivo va a tocar. */
const naming = (goal: Goal, counts: Counts, t: Translate) => {
  const parts = fileKinds
    .filter((kind) => touches(goal, kind) && counts[kind] > 0)
    .map((kind) =>
      counts[kind] === 1 ? t(`count.${kind}.one`) : t(`count.${kind}.many`, counts[kind]),
    )
  if (parts.length < 2) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} ${t('list.and')} ${parts[parts.length - 1]}`
}

/** Una imagen sola no se junta con nada: pasa a PDF. */
const single = (counts: Counts) => counts.image === 1 && counts.pdf === 0

/** Dónde queda lo nuevo. Lo que le pasa a cada archivo ya lo dice su fila. */
const describe = (goal: Goal, counts: Counts, folder: string | undefined, t: Translate) => {
  const keep = folder ? t('describe.keepIn', folder) : t('describe.keep')
  if (goal !== 'join' || single(counts)) return keep
  if (!canRun(goal, counts)) return t('describe.join.needs')
  return `${folder ? t('describe.joinIn', folder) : t('describe.join')} ${t('describe.reorder')}`
}

/** Lo que aparece al elegir una opción se acerca solo, por si quedó debajo del borde. */
const Reveal = ({ on, children }: { on: string | boolean; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useRef(on)
  useEffect(() => {
    if (seen.current === on) return
    seen.current = on
    if (on) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [on])
  return (
    <div ref={ref} className="scroll-my-4 empty:hidden">
      {children}
    </div>
  )
}

/** Una pregunta de la columna, con sus opciones debajo. */
const Step = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col gap-2">
    <h2 className="m-0 px-2.5 text-[16px] leading-6 font-semibold text-text">{title}</h2>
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
  /** Lo que quedó sin hacer de una tarea anterior: el botón cuenta solo eso. */
  rest?: Counts
  settings: Settings
  /** El nombre de la carpeta donde va todo lo nuevo, si se eligió una en Configuración. */
  folder?: string
  /** El nombre del PDF al juntar: lo escrito y el que lleva si no se escribe nada. */
  join: { name: string; fallback: string; onName: (name: string) => void }
  running: boolean
  progress: { done: number; total: number }
  /** Editar páginas y Editar texto traen su propio paso, su resumen y su estado. */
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
  rest,
  settings,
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
  const alone = single(counts)
  const runLabel = pages
    ? t('run.pages')
    : !ready
      ? t(`goal.${goal}`)
      : goal === 'join' && alone
        ? t('run.join.one')
        : t(`run.${goal}`, naming(goal, rest ?? counts, t))
  const { custom } = settings
  const setCustom = (next: Partial<Settings['custom']>) =>
    onSettings({ ...settings, custom: { ...custom, ...next } })
  // Con imágenes y PDF a la vez, cada grupo dice de quién son sus opciones.
  const mixed = counts.image > 0 && counts.pdf > 0
  const groups = [counts.image, counts.pdf, goal === 'convert' && counts.table].filter(Boolean)
  const crowded = groups.length > 1
  const stepFolds = crowded ? MIXED_FOLDS : STEP_FOLDS
  const goalFolds = crowded ? MIXED_FOLDS : GOAL_FOLDS

  const how = (): ReactNode => {
    switch (goal) {
      case 'shrink':
        return (
          <>
            {counts.image > 0 && (
              <Group label={mixed ? t('field.images') : undefined}>
                <ChoiceList
                  dense={stepFolds}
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
                        <div className="flex flex-col gap-0.5">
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
                          <div
                            aria-hidden
                            className="flex justify-between pr-10 text-[13px] text-text-muted"
                          >
                            <span>{t('custom.quality.low')}</span>
                            <span>{t('custom.quality.high')}</span>
                          </div>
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
                {mixed ? (
                  // Junto a las opciones de imágenes, las dos de PDF van en un renglón.
                  <div className="flex flex-col gap-1.5 px-2.5">
                    <Segmented
                      label={t('field.pdf')}
                      value={settings.level}
                      options={levels.map((level) => ({
                        value: level,
                        label: t(`level.${level}`),
                      }))}
                      onValueChange={(level) => onSettings({ ...settings, level })}
                    />
                    <p className="m-0 text-[13px] text-pretty text-text-soft">
                      {t(`hint.level.${settings.level}`)}
                    </p>
                  </div>
                ) : (
                  <ChoiceList
                    dense={stepFolds}
                    label={t('field.pdf')}
                    value={settings.level}
                    options={levels.map((level) => ({
                      value: level,
                      label: t(`level.${level}`),
                      hint: t(`hint.level.${level}`),
                    }))}
                    onValueChange={(level) => onSettings({ ...settings, level })}
                  />
                )}
              </Group>
            )}
          </>
        )
      case 'join':
        return ready ? (
          <div className="flex flex-col gap-1.5 px-2.5">
            <TextField
              label={t('field.namePdf')}
              value={join.name}
              unit=".pdf"
              maxLength={120}
              onValueChange={join.onName}
            />
            {!join.name.trim() && (
              <p className="m-0 text-[13px] text-pretty [overflow-wrap:anywhere] text-text-soft">
                {t('field.namePdf.hint', `${join.fallback}.pdf`)}
              </p>
            )}
          </div>
        ) : null
      case 'convert':
        if (!counts.image && !counts.pdf && !counts.table) return null
        return (
          <>
            {counts.image > 0 && (
              <Group label={t('field.imagesTo')}>
                <ChoiceList
                  dense={stepFolds}
                  label={t('field.imagesTo')}
                  value={settings.format}
                  options={imageTargets.map((format) => ({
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
                  dense={stepFolds}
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
            {counts.table > 0 && (
              <Group label={t('field.tableTo')}>
                <ChoiceList
                  dense={stepFolds}
                  label={t('field.tableTo')}
                  value={settings.tableTo}
                  options={tableTargets.map((to) => ({
                    value: to,
                    label: t(`tableTo.${to}`),
                    hint: t(`hint.tableTo.${to}`),
                  }))}
                  onValueChange={(tableTo) => onSettings({ ...settings, tableTo })}
                />
              </Group>
            )}
          </>
        )
      case 'resize':
        return (
          <Group>
            <ChoiceList
              dense={stepFolds}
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
      case 'unmark':
        return (
          <div className="flex flex-col gap-2 px-2.5 text-[13px] text-pretty text-text-soft">
            <p className="m-0">{t('unmark.how')}</p>
            <p className="m-0">{t('write.legal.short')}</p>
          </div>
        )
      case 'pages':
      case 'write':
        return pages?.step ?? null
    }
  }
  const second = how()

  return (
    <section aria-label={t('goal.label')} className="flex min-h-0 flex-1 flex-col">
      {/* Mientras corre una tarea, las opciones quedan quietas. */}
      <fieldset
        disabled={running}
        className="m-0 flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-y-auto border-0 [@media(max-height:740px)]:pb-1 [@media(max-height:800px)]:gap-4 pt-3.5 pr-0 pb-4 pl-2.5 [scrollbar-gutter:stable]"
      >
        <Step title={t('step.goal')}>
          {pages ? (
            // Al editar páginas o texto, la lista se pliega: el lugar es para el trabajo.
            <div className="px-2.5">
              <Select<Goal>
                label={t('step.goal')}
                value={goal}
                options={goals.map((option) => ({ value: option, label: t(`goal.${option}`) }))}
                onValueChange={onGoal}
              />
            </div>
          ) : (
            <ChoiceList
              dense={goalFolds}
              label={t('step.goal')}
              value={goal}
              options={goals.map((option) => ({
                value: option,
                label: t(`goal.${option}`),
                hint: t(option === 'join' && alone ? 'hint.goal.join.one' : `hint.goal.${option}`),
              }))}
              onValueChange={onGoal}
            />
          )}
        </Step>
        {second && (
          <Reveal on={goal}>
            <Step title={t(`step.${goal}`)}>
              <div className="flex flex-col gap-4">{second}</div>
            </Step>
          </Reveal>
        )}
      </fieldset>
      <ActionPanel
        summary={pages ? pages.summary : describe(goal, counts, folder, t)}
        runLabel={runLabel}
        running={running}
        progress={pages ? undefined : progress}
        busyLabel={
          pages ? t('pages.saving') : t(`running.${goal as Exclude<Goal, 'pages' | 'write'>}`)
        }
        disabled={!ready}
        result={result}
        onRun={onRun}
        onCancel={pages ? undefined : onCancel}
      />
    </section>
  )
}
