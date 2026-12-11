import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n'
import { Button, ProgressBar, Spinner } from '@/ui/atoms'

type ActionPanelProps = {
  label: string
  fields: ReactNode
  summary: string
  runLabel: string
  running: boolean
  /** Sin avance que contar (guardar un solo archivo), se muestra `busyLabel`. */
  progress?: { done: number; total: number }
  busyLabel?: string
  disabled?: boolean
  onRun: () => void
}

/** Opciones arriba, a todo el ancho; abajo, qué va a pasar y el botón. */
export const ActionPanel = ({
  label,
  fields,
  summary,
  runLabel,
  running,
  progress,
  busyLabel,
  disabled,
  onRun,
}: ActionPanelProps) => {
  const t = useT()

  return (
    <section
      aria-label={label}
      className="flex shrink-0 flex-col gap-4 border-t border-line bg-sidebar px-5 py-4"
    >
      {/* Mientras corre una tarea, las opciones quedan quietas. */}
      <fieldset
        disabled={running}
        className="m-0 grid min-w-0 grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 border-0 p-0 empty:hidden"
      >
        {fields}
      </fieldset>

      <div className="flex min-h-8 items-center justify-between gap-6">
        <p className="m-0 min-w-0 text-[12px] text-pretty text-text-soft">{summary}</p>
        {running && !progress ? (
          <span className="flex h-8 shrink-0 items-center gap-2 text-[12px] text-text-soft">
            <Spinner />
            {busyLabel}
          </span>
        ) : running && progress ? (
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
          <span className="shrink-0">
            <Button variant="primary" onClick={onRun} disabled={disabled}>
              {runLabel}
            </Button>
          </span>
        )}
      </div>
    </section>
  )
}
