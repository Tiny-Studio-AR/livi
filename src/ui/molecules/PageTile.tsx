import type { CSSProperties, HTMLAttributes, Ref } from 'react'
import { RotateCw, Trash2, Undo2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { IconButton, Spinner, Tooltip } from '@/ui/atoms'

type PageTileProps = {
  number: number
  thumb?: string
  /** Proporción ancho / alto de la página sin girar. */
  ratio: number
  rotate: number
  removed: boolean
  dragging?: boolean
  /** Lo que hace arrastrable la miniatura (dnd-kit). */
  handle?: HTMLAttributes<HTMLDivElement>
  tileRef?: Ref<HTMLLIElement>
  style?: CSSProperties
  onTurn: () => void
  onToggle: () => void
}

export const PageTile = ({
  number,
  thumb,
  ratio,
  rotate,
  removed,
  dragging,
  handle,
  tileRef,
  style,
  onTurn,
  onToggle,
}: PageTileProps) => {
  const t = useT()
  const sideways = rotate % 180 !== 0
  // Lo que ocupa la página ya girada, para que entre en el cuadro sin cortarse.
  const shown = sideways ? 1 / ratio : ratio
  const box = shown >= 1 ? { width: '100%' } : { height: '100%' }
  // Girada, el ancho de la imagen pasa a ser el alto del cuadro.
  const inner = { width: sideways ? `${100 / shown}%` : '100%' }

  return (
    <li ref={tileRef} style={style} className={cn('list-none', dragging && 'z-10')}>
      <div
        {...handle}
        aria-label={t('pages.page', number)}
        className={cn(
          'flex aspect-square cursor-grab items-center justify-center rounded-control bg-subtle p-2 outline-none focus-visible:ring-2 focus-visible:ring-brand active:cursor-grabbing',
          dragging && 'shadow-float',
        )}
      >
        <div
          className={cn(
            'flex items-center justify-center transition-opacity duration-150',
            removed && 'opacity-30',
          )}
          style={{ ...box, aspectRatio: shown }}
        >
          {thumb ? (
            <img
              src={thumb}
              alt=""
              draggable={false}
              className="block max-w-none shrink-0 bg-white shadow-raised transition-transform duration-200 ease-out"
              style={{ ...inner, transform: `rotate(${rotate}deg)` }}
            />
          ) : (
            <Spinner />
          )}
        </div>
      </div>
      <div className="mt-1.5 flex h-8 items-center justify-between pl-1">
        <span
          className={cn(
            'text-[12px] tabular-nums',
            removed ? 'text-text-muted line-through' : 'text-text-soft',
          )}
        >
          {number}
        </span>
        <span className="flex">
          {!removed && (
            <Tooltip content={t('pages.turn')}>
              <IconButton label={t('pages.turn')} onClick={onTurn}>
                <RotateCw />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip content={removed ? t('pages.restore') : t('pages.remove')}>
            <IconButton label={removed ? t('pages.restore') : t('pages.remove')} onClick={onToggle}>
              {removed ? <Undo2 /> : <Trash2 />}
            </IconButton>
          </Tooltip>
        </span>
      </div>
    </li>
  )
}
