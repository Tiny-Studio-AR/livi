import { useEffect, useState } from 'react'
import { Dialog } from 'radix-ui'
import { ChevronLeft, ChevronRight, RotateCwSquare, Trash2, Undo2, X } from 'lucide-react'
import { useT } from '@/lib/i18n'
import type { PageItem } from '@/lib/preview'
import { IconButton, Tooltip } from '@/ui/atoms'
import { PageSheet } from '@/ui/molecules'

type PagePreviewProps = {
  /** La página a la vista; sin página, está cerrada. */
  item: PageItem | null
  ratio: number
  /** La miniatura, mientras llega la imagen grande. */
  thumb?: string
  /** Pide la página en grande como URL local. */
  load: (index: number) => Promise<string>
  onClose: () => void
  /** Pasa a la página de al lado, si hay. */
  onPrevious?: () => void
  onNext?: () => void
  /** El lugar de la página en el PDF nuevo. Una página sacada no tiene: va el que tenía. */
  place?: number
  /** Cuántas páginas hay para contar: las que quedan, o todas si esta se sacó. */
  total: number
  onTurn: () => void
  onToggle: () => void
}

/** Una página en grande, para leerla antes de girarla o sacarla. */
export const PagePreview = ({
  item,
  ratio,
  thumb,
  load,
  onClose,
  onPrevious,
  onNext,
  place,
  total,
  onTurn,
  onToggle,
}: PagePreviewProps) => {
  const t = useT()
  const index = item?.index
  const [large, setLarge] = useState<{ index: number; url: string } | null>(null)

  useEffect(() => {
    if (index === undefined) return
    let cancelled = false
    let url: string | null = null
    load(index)
      .then((loaded) => {
        url = loaded
        if (cancelled) URL.revokeObjectURL(loaded)
        else setLarge({ index, url: loaded })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
      setLarge(null)
    }
  }, [index, load])

  return (
    <Dialog.Root open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 dark:bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') onPrevious?.()
            if (event.key === 'ArrowRight') onNext?.()
          }}
          className="fixed inset-4 z-50 flex flex-col overflow-hidden rounded-panel border border-line bg-canvas shadow-float outline-none"
        >
          {item && (
            <>
              <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line pr-2 pl-5">
                <Dialog.Title className="m-0 flex min-w-0 items-baseline gap-2 text-[14px] font-medium text-text tabular-nums">
                  <span className="shrink-0">
                    {t('pages.pageOf', { done: place ?? item.index + 1, total })}
                  </span>
                  {item.removed && (
                    <span className="truncate text-[13px] font-normal text-text-muted">
                      {t('pages.removedNote')}
                    </span>
                  )}
                </Dialog.Title>
                <span className="flex">
                  {!item.removed && (
                    <Tooltip content={t('pages.turn')} side="bottom">
                      <IconButton label={t('pages.turn')} onClick={onTurn}>
                        <RotateCwSquare />
                      </IconButton>
                    </Tooltip>
                  )}
                  <Tooltip
                    content={item.removed ? t('pages.restore') : t('pages.remove')}
                    side="bottom"
                  >
                    <IconButton
                      label={item.removed ? t('pages.restore') : t('pages.remove')}
                      onClick={onToggle}
                    >
                      {item.removed ? <Undo2 /> : <Trash2 />}
                    </IconButton>
                  </Tooltip>
                  <Dialog.Close asChild>
                    <IconButton label={t('dialog.close')}>
                      <X />
                    </IconButton>
                  </Dialog.Close>
                </span>
              </header>
              <div className="flex min-h-0 flex-1 items-center gap-2 bg-subtle px-2">
                <IconButton
                  label={t('pages.previous')}
                  onClick={onPrevious}
                  disabled={!onPrevious}
                  className="disabled:pointer-events-none disabled:opacity-30"
                >
                  <ChevronLeft />
                </IconButton>
                <div className="flex h-full min-w-0 flex-1 py-4">
                  <div className="flex size-full items-center justify-center [container-type:size]">
                    <PageSheet
                      src={large?.index === item.index ? large.url : thumb}
                      ratio={ratio}
                      rotate={item.rotate}
                      fit="area"
                      dimmed={item.removed}
                    />
                  </div>
                </div>
                <IconButton
                  label={t('pages.next')}
                  onClick={onNext}
                  disabled={!onNext}
                  className="disabled:pointer-events-none disabled:opacity-30"
                >
                  <ChevronRight />
                </IconButton>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
