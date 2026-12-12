import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { Button, ProgressBar, Spinner, Tooltip } from '@/ui/atoms'

/** Cómo terminó la tarea y, si dejó algo, cómo verlo en su carpeta o seguir con eso. */
export type ActionResult = {
  text: string
  onReveal?: () => void
  onContinue?: () => void
  /** El nombre del botón de seguir, cuando lo nuevo es un solo archivo. */
  continueLabel?: string
}

type ActionPanelProps = {
  /** Lo que falta saber antes de apretar el botón: dónde queda, qué cambia de formato. */
  summary: string
  runLabel: string
  running: boolean
  /** Sin avance que contar (guardar un solo archivo), se muestra solo `busyLabel`. */
  progress?: { done: number; total: number }
  /** Lo que se está haciendo: "Comprimiendo…". */
  busyLabel?: string
  disabled?: boolean
  result?: ActionResult | null
  onRun: () => void
  onCancel?: () => void
}

/** El cierre de la columna, siempre a la vista: qué va a pasar y el botón que lo hace.
 * Mientras corre muestra el avance; al terminar, el resultado y cómo seguir. */
export const ActionPanel = ({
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
    <div className="flex shrink-0 flex-col gap-3 border-t border-line px-5 pt-4 pb-5 [@media(max-height:740px)]:pt-3 [@media(max-height:740px)]:pb-4">
      {!finished && !running && (
        <p className="m-0 text-[13px] text-pretty text-text-soft">{summary}</p>
      )}
      <p
        role="status"
        className={cn(
          'm-0 text-[16px] leading-snug font-semibold text-pretty text-text',
          !finished && 'sr-only',
        )}
      >
        {finished?.text}
      </p>
      {running && !progress ? (
        <span className="flex min-h-10 items-center gap-2 text-[14px] text-text-soft">
          <Spinner />
          {busyLabel}
        </span>
      ) : running && progress ? (
        <div className="flex flex-col gap-3">
          <span className="text-[14px] text-text">{busyLabel}</span>
          <div className="flex items-center gap-3">
            <ProgressBar
              value={progress.done}
              max={progress.total}
              label={t('progress.count', progress)}
            />
            <span className="shrink-0 text-[13px] text-text-soft tabular-nums">
              {t('progress.count', progress)}
            </span>
          </div>
          {onCancel && (
            <Button size="lg" onClick={onCancel}>
              {t('action.cancel')}
            </Button>
          )}
        </div>
      ) : finished?.onReveal ? (
        <div className="flex flex-col gap-2">
          {finished.onContinue ? (
            <>
              <Button variant="primary" size="lg" onClick={finished.onReveal}>
                {t('files.reveal')}
              </Button>
              <Tooltip content={t('result.continue.hint')}>
                <Button size="lg" onClick={finished.onContinue}>
                  {finished.continueLabel ?? t('result.continue')}
                </Button>
              </Tooltip>
            </>
          ) : (
            <>
              {/* Quedó algo por hacer: eso va primero. */}
              <Button variant="primary" size="lg" onClick={onRun} disabled={disabled}>
                {runLabel}
              </Button>
              <Button size="lg" onClick={finished.onReveal}>
                {t('files.reveal')}
              </Button>
            </>
          )}
        </div>
      ) : (
        <Button variant="primary" size="lg" onClick={onRun} disabled={disabled}>
          {runLabel}
        </Button>
      )}
    </div>
  )
}
