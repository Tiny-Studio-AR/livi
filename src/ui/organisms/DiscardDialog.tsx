import { useRef } from 'react'
import { AlertDialog } from 'radix-ui'
import { useT } from '@/lib/i18n'
import { Button } from '@/ui/atoms'

type DiscardDialogProps = {
  /** El PDF con páginas cambiadas y sin guardar; sin nombre, está cerrado. */
  name: string | null
  /** Descartar también cierra la ventana: el botón lo dice. */
  closes?: boolean
  /** Qué se cambió: las páginas o el texto. */
  kind?: 'pages' | 'write'
  onKeep: () => void
  onDiscard: () => void
}

/** Antes de perder lo hecho en Páginas: vaciar la lista, quitar el PDF, pasar a otro o
 * cerrar la ventana. Lo que se destaca es seguir editando: descartar no tiene vuelta. */
export const DiscardDialog = ({ name, closes, kind, onKeep, onDiscard }: DiscardDialogProps) => {
  const t = useT()
  // Al descartar, el diálogo también se cierra: ese cierre no es "seguir editando".
  const discarded = useRef(false)
  return (
    <AlertDialog.Root
      open={name !== null}
      onOpenChange={(open) => {
        if (open) return
        if (!discarded.current) onKeep()
        discarded.current = false
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-black/40 dark:bg-black/60" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-panel border border-line bg-canvas p-5 shadow-float outline-none">
          <AlertDialog.Title className="m-0 text-[15px] font-semibold text-balance text-text">
            {t('discard.title')}
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-2 mb-5 text-[14px] text-pretty break-words text-text-soft">
            {t(kind === 'write' ? 'discard.body.write' : 'discard.body', name ?? '')}
          </AlertDialog.Description>
          <div className="flex justify-end gap-2">
            <AlertDialog.Action asChild>
              <Button
                variant="danger"
                onClick={() => {
                  discarded.current = true
                  onDiscard()
                }}
              >
                {t(closes ? 'discard.close' : 'discard.confirm')}
              </Button>
            </AlertDialog.Action>
            <AlertDialog.Cancel asChild>
              <Button variant="primary">{t('discard.keep')}</Button>
            </AlertDialog.Cancel>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
