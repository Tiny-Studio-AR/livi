import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useT } from '@/lib/i18n'
import type { PageItem, PageSize } from '@/lib/preview'
import { PageTile } from '@/ui/molecules'
import { PagePreview } from './PagePreview'

type PageGridProps = {
  items: PageItem[]
  sizes: PageSize[]
  thumbs: Record<number, string>
  /** Las páginas elegidas para girar o sacar juntas. */
  selected: string[]
  onSelect: (id: string, range: boolean) => void
  /** Avisa que la miniatura de una página hace falta: está a la vista. */
  onNeed: (index: number) => void
  /** Pide la página en grande como URL local. */
  loadLarge: (index: number) => Promise<string>
  onItems: Dispatch<SetStateAction<PageItem[]>>
  onTurn: (id: string) => void
  onToggle: (id: string) => void
}

const ratioOf = (size?: PageSize) => (size ? size.width / size.height : 0.75)

const SortablePage = ({
  item,
  place,
  size,
  thumb,
  selected,
  onNeed,
  onSelect,
  onView,
  onTurn,
  onToggle,
}: {
  item: PageItem
  /** El lugar que le toca en el PDF nuevo. Una página sacada no tiene. */
  place?: number
  size?: PageSize
  thumb?: string
  selected: boolean
  onNeed: (index: number) => void
  onSelect: (range: boolean) => void
  onView: () => void
  onTurn: () => void
  onToggle: () => void
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  })
  const { index } = item
  const visible = useCallback(() => onNeed(index), [onNeed, index])
  return (
    <PageTile
      number={place ?? index + 1}
      was={place !== undefined && place !== index + 1 ? index + 1 : undefined}
      thumb={thumb}
      ratio={ratioOf(size)}
      rotate={item.rotate}
      removed={item.removed}
      selected={selected}
      dragging={isDragging}
      handle={{ ...attributes, ...listeners }}
      tileRef={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onVisible={visible}
      onSelect={onSelect}
      onView={onView}
      onTurn={onTurn}
      onToggle={onToggle}
    />
  )
}

export const PageGrid = ({
  items,
  sizes,
  thumbs,
  selected,
  onSelect,
  onNeed,
  loadLarge,
  onItems,
  onTurn,
  onToggle,
}: PageGridProps) => {
  const t = useT()
  const [viewing, setViewing] = useState<string | null>(null)
  const sensors = useSensors(
    // Un poco de recorrido antes de arrastrar, para que los clics sigan siendo clics.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    onItems((current) => {
      const from = current.findIndex((item) => item.id === active.id)
      const to = current.findIndex((item) => item.id === over.id)
      return arrayMove(current, from, to)
    })
  }

  const places = new Map(
    items.filter((item) => !item.removed).map((item, at) => [item.id, at + 1] as const),
  )
  const position = items.findIndex((item) => item.id === viewing)
  const viewed = position >= 0 ? items[position] : null
  const previous = items[position - 1]
  const next = position >= 0 ? items[position + 1] : undefined

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{
          screenReaderInstructions: { draggable: t('pages.dragHelp') },
        }}
      >
        <SortableContext items={items.map((item) => item.id)} strategy={rectSortingStrategy}>
          <ol
            aria-label={t('pages.label')}
            className="m-0 grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-4 gap-y-3 p-5"
          >
            {items.map((item) => (
              <SortablePage
                key={item.id}
                item={item}
                place={places.get(item.id)}
                size={sizes[item.index]}
                thumb={thumbs[item.index]}
                selected={selected.includes(item.id)}
                onSelect={(range) => onSelect(item.id, range)}
                onNeed={onNeed}
                onView={() => setViewing(item.id)}
                onTurn={() => onTurn(item.id)}
                onToggle={() => onToggle(item.id)}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <PagePreview
        item={viewed}
        ratio={ratioOf(viewed ? sizes[viewed.index] : undefined)}
        thumb={viewed ? thumbs[viewed.index] : undefined}
        load={loadLarge}
        place={viewed ? places.get(viewed.id) : undefined}
        total={viewed && places.has(viewed.id) ? places.size : items.length}
        onClose={() => setViewing(null)}
        onPrevious={previous && (() => setViewing(previous.id))}
        onNext={next && (() => setViewing(next.id))}
        onTurn={() => viewed && onTurn(viewed.id)}
        onToggle={() => viewed && onToggle(viewed.id)}
      />
    </>
  )
}
