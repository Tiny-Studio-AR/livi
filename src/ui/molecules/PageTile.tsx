import { useEffect, useRef, type CSSProperties, type HTMLAttributes, type Ref } from 'react'
import { Check, Maximize2, RotateCwSquare, Trash2, Undo2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { IconButton, Tooltip } from '@/ui/atoms'
import { PageSheet } from './PageSheet'

type PageTileProps = {
  /** El lugar en el PDF nuevo; si la página se sacó, el que tenía. */
  number: number
  /** El lugar que tenía en el original, cuando cambió. */
  was?: number
  thumb?: string
  /** Proporción ancho / alto de la página sin girar. */
  ratio: number
  rotate: number
  removed: boolean
  /** Elegida para girar o sacar junto con otras. */
  selected?: boolean
  dragging?: boolean
  /** Lo que hace arrastrable la miniatura (dnd-kit). */
  handle?: HTMLAttributes<HTMLDivElement>
  tileRef?: Ref<HTMLLIElement>
  style?: CSSProperties
  /** La miniatura entró a la vista y todavía no tiene imagen. */
  onVisible?: () => void
  /** Clic en la miniatura. `range`: con Mayús, elige el tramo desde la anterior. */
  onSelect: (range: boolean) => void
  onView: () => void
  onTurn: () => void
  onToggle: () => void
}

export const PageTile = ({
  number,
  was,
  thumb,
  ratio,
  rotate,
  removed,
  selected,
  dragging,
  handle,
  tileRef,
  style,
  onVisible,
  onSelect,
  onView,
  onTurn,
  onToggle,
}: PageTileProps) => {
  const t = useT()
  const frame = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = frame.current
    if (thumb || !onVisible || !node) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onVisible()
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [thumb, onVisible])

  return (
    <li ref={tileRef} style={style} className={cn('group/tile list-none', dragging && 'z-10')}>
      <div
        ref={frame}
        {...handle}
        aria-label={[
          t('pages.page', number),
          removed ? t('pages.removed').toLowerCase() : rotate ? t('pages.turned') : null,
        ]
          .filter(Boolean)
          .join(', ')}
        aria-pressed={selected}
        onClick={(event) => onSelect(event.shiftKey)}
        onDoubleClick={onView}
        onKeyDown={(event) => {
          // Espacio mueve la página; Enter la elige.
          if (event.key !== 'Enter') return handle?.onKeyDown?.(event)
          event.preventDefault()
          onSelect(event.shiftKey)
        }}
        className={cn(
          'relative flex aspect-square cursor-grab items-center justify-center rounded-control bg-subtle p-2 outline-offset-2 active:cursor-grabbing',
          selected && 'ring-2 ring-brand',
          dragging && 'shadow-float',
        )}
      >
        <PageSheet src={thumb} ratio={ratio} rotate={rotate} fit="square" dimmed={removed} />
        {/* Elegida lleva su marca: el aro solo se confunde con el del foco. */}
        {selected && (
          <span
            aria-hidden
            className="absolute top-1.5 left-1.5 flex size-5 items-center justify-center rounded-full bg-brand text-white"
          >
            <Check className="size-3.5 stroke-[2.5]" />
          </span>
        )}
      </div>
      <div className="mt-1.5 flex h-8 items-center justify-between pl-1">
        <span
          className={cn(
            'min-w-0 truncate text-[13px] tabular-nums',
            removed ? 'text-text-muted' : 'text-text-soft',
          )}
        >
          {removed
            ? `${number} · ${t('pages.removed')}`
            : was
              ? `${number} · ${t('pages.was', was)}`
              : number}
        </span>
        {/* Los botones aparecen al acercarse a la página: quietos, compiten con ella. */}
        <span
          className={cn(
            'flex transition-opacity duration-100',
            !removed &&
              !selected &&
              'opacity-0 group-focus-within/tile:opacity-100 group-hover/tile:opacity-100',
          )}
        >
          <Tooltip content={t('pages.view')}>
            <IconButton label={t('pages.view')} onClick={onView}>
              <Maximize2 />
            </IconButton>
          </Tooltip>
          {!removed && (
            <Tooltip content={t('pages.turn')}>
              <IconButton label={t('pages.turn')} onClick={onTurn}>
                <RotateCwSquare />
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
