import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { Button, ProgressBar, Spinner } from '@/ui/atoms'

/** Cómo terminó la tarea y, si dejó algo, cómo verlo en su carpeta o seguir con eso. */
export type ActionResult = { text: string; onReveal?: () => void; onContinue?: () => void }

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
  result?: ActionResult | null
  onRun: () => void
  onCancel?: () => void
}

/** Opciones arriba, a todo el ancho; abajo, qué va a pasar y el botón.
 * Al terminar, esa línea cuenta el resultado y el botón principal lleva a la carpeta. */
export const ActionPanel = ({
  label,
  fields,
  summary,
  runLabel,
  running,
  progress,
  busyLabel,
  disabled,
  result,
  onRun,
  onCancel,
}: ActionPanelProps) => {
  const t = useT()
  const finished = !running && result ? result : null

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
        <div className="min-w-0">
          {!finished && <p className="m-0 text-[13px] text-pretty text-text-soft">{summary}</p>}
          <p
            role="status"
            className={cn(
              'm-0 text-[15px] font-medium text-pretty text-text',
              !finished && 'sr-only',
            )}
          >
            {finished?.text}
          </p>
        </div>
        {running && !progress ? (
          <span className="flex h-8 shrink-0 items-center gap-2 text-[13px] text-text-soft">
            <Spinner />
            {busyLabel}
          </span>
        ) : running && progress ? (
          <div className="flex shrink-0 items-center gap-3">
            <span className="w-28">
              <ProgressBar
                value={progress.done}
                max={progress.total}
                label={t('progress.count', progress)}
              />
            </span>
            <span className="shrink-0 text-[13px] text-text-soft tabular-nums">
              {t('progress.count', progress)}
            </span>
            {onCancel && <Button onClick={onCancel}>{t('action.cancel')}</Button>}
          </div>
        ) : finished?.onReveal ? (
          <span className="flex shrink-0 gap-2">
            {finished.onContinue ? (
              <Button onClick={finished.onContinue}>{t('result.continue')}</Button>
            ) : (
              <Button onClick={onRun} disabled={disabled}>
                {runLabel}
              </Button>
            )}
            <Button variant="primary" onClick={finished.onReveal}>
              {t('files.reveal')}
            </Button>
          </span>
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
