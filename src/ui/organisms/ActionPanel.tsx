import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n'
import { Button, ProgressBar } from '@/ui/atoms'

type ActionPanelProps = {
  label: string
  fields: ReactNode
  summary: string
  runLabel: string
  running: boolean
  progress: { done: number; total: number }
  disabled?: boolean
  onRun: () => void
}

export const ActionPanel = ({
  label,
  fields,
  summary,
  runLabel,
  running,
  progress,
  disabled,
  onRun,
}: ActionPanelProps) => {
  const t = useT()

  return (
    <section
      aria-label={label}
      className="flex shrink-0 items-end justify-between gap-8 border-t border-line bg-sidebar px-5 py-4"
    >
      {/* Mientras corre una tarea, las opciones quedan quietas. */}
      <fieldset
        disabled={running}
        className="m-0 grid min-w-0 grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 border-0 p-0"
      >
        {fields}
      </fieldset>

      <div className="flex w-72 shrink-0 flex-col items-end gap-2.5">
        <p className="m-0 text-right text-[12px] text-pretty text-text-soft">{summary}</p>
        {running ? (
          <div className="flex h-8 w-full items-center gap-3">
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
          <Button variant="primary" onClick={onRun} disabled={disabled}>
            {runLabel}
          </Button>
        )}
      </div>
    </section>
  )
}
