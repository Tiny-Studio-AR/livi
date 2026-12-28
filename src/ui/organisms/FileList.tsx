import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { formatBytes } from '@/lib/format'
import { useT } from '@/lib/i18n'
import type { FileKind } from '@/lib/ipc'
import type { FileEntry } from '@/lib/jobs'
import { FileRow } from '@/ui/molecules'

type FileListProps = {
  files: FileEntry[]
  locale: string
  locked: boolean
  /** Si lo que se eligió hacer toca a los archivos de ese tipo. */
  active: (kind: FileKind) => boolean
  /** Lo que le va a pasar a ese archivo con lo elegido, para decirlo en su fila. */
  plan: (file: FileEntry) => string | undefined
  /** Las filas llevan su lugar en el PDF: el orden es parte del resultado. */
  numbered?: boolean
  onMove: (from: string, to: string) => void
  onReveal: (path: string) => void
  /** Abrir un PDF o una tabla para leerlos. */
  onView?: (path: string) => void
  /** Volver a intentar con un archivo que falló; sin esto, la fila no lo ofrece. */
  onRetry?: (path: string) => void
  onRemove: (path: string) => void
}

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path

/** Las filas solo suben y bajan. */
const vertical: Modifier = ({ transform }) => ({ ...transform, x: 0 })

type SortableFileProps = Omit<FileListProps, 'files' | 'onMove' | 'numbered'> & {
  file: FileEntry
  sortable: boolean
  order?: number | null
}

const SortableFile = ({
  file,
  locale,
  locked,
  active,
  plan,
  sortable,
  order,
  onReveal,
  onView,
  onRetry,
  onRemove,
}: SortableFileProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: file.path, disabled: locked || !sortable })

  const outputPath = file.outputPath
  const after = file.bytesAfter
  // El motor solo manda el peso nuevo cuando la diferencia dice algo.
  const weighed = after != null
  const output = outputPath
    ? {
        name: baseName(outputPath),
        size: weighed ? formatBytes(after, locale) : undefined,
        ratio: weighed && file.bytes > 0 ? after / file.bytes : undefined,
      }
    : undefined

  return (
    <FileRow
      name={file.name}
      path={file.path}
      kind={file.kind}
      size={formatBytes(file.bytes, locale)}
      status={file.status}
      output={output}
      error={file.error}
      locked={locked}
      dimmed={!active(file.kind) && !file.status}
      note={file.status ? undefined : plan(file)}
      order={order}
      drag={
        sortable
          ? {
              rowRef: setNodeRef,
              style: { transform: CSS.Translate.toString(transform), transition },
              row: listeners,
              handleRef: setActivatorNodeRef,
              handle: attributes,
              dragging: isDragging,
            }
          : undefined
      }
      onReveal={outputPath ? () => onReveal(outputPath) : undefined}
      onView={
        onView && (file.kind === 'pdf' || file.kind === 'table')
          ? () => onView(file.path)
          : undefined
      }
      onRetry={onRetry ? () => onRetry(file.path) : undefined}
      onRemove={() => onRemove(file.path)}
    />
  )
}

/** La cola. El orden de las filas es el orden en que se unen los PDF y las imágenes. */
export const FileList = ({ files, onMove, numbered, ...row }: FileListProps) => {
  const t = useT()
  const joined = files.filter((file) => row.active(file.kind))
  const orderOf = (file: FileEntry) => {
    if (!numbered || joined.length < 2) return undefined
    const place = joined.indexOf(file)
    return place < 0 ? null : place + 1
  }
  const sensors = useSensors(
    // Un poco de recorrido antes de arrastrar, para que los clics sigan siendo clics.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(String(active.id), String(over.id))
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[vertical]}
      onDragEnd={onDragEnd}
      accessibility={{ screenReaderInstructions: { draggable: t('files.dragHelp') } }}
    >
      <SortableContext
        items={files.map((file) => file.path)}
        strategy={verticalListSortingStrategy}
      >
        <ul className="m-0 list-none p-0">
          {files.map((file) => (
            <SortableFile
              key={file.path}
              file={file}
              sortable={files.length > 1}
              order={orderOf(file)}
              {...row}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}
