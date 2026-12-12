import { useRef } from 'react'
import { AlertDialog } from 'radix-ui'
import { useT } from '@/lib/i18n'
import { Button } from '@/ui/atoms'

type TightDialogProps = {
  /** Cuántos textos no entran en su lugar; con 0, está cerrado. */
  count: number
  onReview: () => void
  onSave: () => void
}

/** Antes de guardar textos que pisan a otros o se salen de la hoja. Lo que se destaca es
 * revisarlos: guardar igual es válido, pero el PDF queda así. */
export const TightDialog = ({ count, onReview, onSave }: TightDialogProps) => {
  const t = useT()
  // Al guardar, el diálogo también se cierra: ese cierre no es "revisar".
  const saved = useRef(false)
  // Al revisar, el foco va al texto que no entra, no de vuelta a Guardar.
  const reviewing = useRef(false)
  return (
    <AlertDialog.Root
      open={count > 0}
      onOpenChange={(open) => {
        if (open) return
        if (!saved.current) {
          reviewing.current = true
          onReview()
        }
        saved.current = false
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-black/40 dark:bg-black/60" />
        <AlertDialog.Content
          onCloseAutoFocus={(event) => {
            if (reviewing.current) event.preventDefault()
            reviewing.current = false
          }}
          className="fixed top-1/2 left-1/2 z-50 w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-panel border border-line bg-canvas p-5 shadow-float outline-none"
        >
          <AlertDialog.Title className="m-0 text-[15px] font-semibold text-balance text-text">
            {t('write.tight.title')}
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-2 mb-5 text-[14px] text-pretty text-text-soft">
            {count === 1 ? t('write.tight.one') : t('write.tight.many', count)}
          </AlertDialog.Description>
          <div className="flex justify-end gap-2">
            <AlertDialog.Action asChild>
              <Button
                onClick={() => {
                  saved.current = true
                  onSave()
                }}
              >
                {t('write.tight.save')}
              </Button>
            </AlertDialog.Action>
            <AlertDialog.Cancel asChild>
              <Button variant="primary">{t('write.tight.review')}</Button>
            </AlertDialog.Cancel>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
