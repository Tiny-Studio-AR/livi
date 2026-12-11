import type { Dispatch, SetStateAction } from 'react'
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

type PageGridProps = {
  items: PageItem[]
  sizes: PageSize[]
  thumbs: Record<number, string>
  onItems: Dispatch<SetStateAction<PageItem[]>>
  onTurn: (id: string) => void
  onToggle: (id: string) => void
}

const SortablePage = ({
  item,
  size,
  thumb,
  onTurn,
  onToggle,
}: {
  item: PageItem
  size?: PageSize
  thumb?: string
  onTurn: () => void
  onToggle: () => void
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  })
  return (
    <PageTile
      number={item.index + 1}
      thumb={thumb}
      ratio={size ? size.width / size.height : 0.75}
      rotate={item.rotate}
      removed={item.removed}
      dragging={isDragging}
      handle={{ ...attributes, ...listeners }}
      tileRef={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onTurn={onTurn}
      onToggle={onToggle}
    />
  )
}

export const PageGrid = ({ items, sizes, thumbs, onItems, onTurn, onToggle }: PageGridProps) => {
  const t = useT()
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

  return (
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
              size={sizes[item.index]}
              thumb={thumbs[item.index]}
              onTurn={() => onTurn(item.id)}
              onToggle={() => onToggle(item.id)}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}
