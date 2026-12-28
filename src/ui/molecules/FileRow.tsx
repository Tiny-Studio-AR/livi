import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import {
  ArrowUpRight,
  CircleAlert,
  Eye,
  FileText,
  FolderOpen,
  GripVertical,
  Image,
  RotateCw,
  Table,
  Type,
  X,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { codecStore } from '@/lib/codecs'
import type { FileKind } from '@/lib/ipc'
import { useT } from '@/lib/i18n'
import type { JobError, JobStatus } from '@/lib/jobs'
import { IconButton, Spinner, Tooltip } from '@/ui/atoms'
import { SizeChange } from './SizeChange'

const icons: Record<FileKind, typeof FileText> = {
  image: Image,
  pdf: FileText,
  text: Type,
  table: Table,
}

/** Por qué no se guardó nada, según el tipo de archivo. */
const unchangedKey = {
  image: 'result.unchanged',
  pdf: 'result.pdfUnchanged',
  text: 'result.alreadyMarkdown',
  table: 'result.unchanged',
} as const

/** Un nombre largo se corta antes de la extensión, que queda siempre a la vista. */
const FileName = ({ name, className }: { name: string; className?: string }) => {
  const dot = name.lastIndexOf('.')
  const cut = dot > 0 ? dot : name.length
  return (
    <span className={cn('flex min-w-0', className)}>
      <span className="truncate">{name.slice(0, cut)}</span>
      <span className="shrink-0">{name.slice(cut)}</span>
    </span>
  )
}

/** Lo que hace arrastrable la fila (dnd-kit). */
export type RowDrag = {
  rowRef: Ref<HTMLLIElement>
  style: CSSProperties
  /** Va en la fila: arrastrar con el mouse desde cualquier parte. */
  row?: HTMLAttributes<HTMLLIElement>
  /** Va en la manija: mover con el teclado. */
  handleRef: Ref<HTMLButtonElement>
  handle: HTMLAttributes<HTMLButtonElement>
  dragging: boolean
}

type FileRowProps = {
  name: string
  path: string
  kind: FileKind
  size: string
  status?: JobStatus
  /** Sin ratio no se muestra la diferencia de peso (unir, separar, rotar). */
  output?: { name: string; size?: string; ratio?: number }
  error?: JobError | null
  locked: boolean
  /** La acción elegida no toca este archivo. */
  dimmed?: boolean
  /** Lo que le va a pasar con lo elegido, o por qué queda afuera. Va antes de hacerlo. */
  note?: string
  /** El lugar que ocupa en el PDF al juntar. `null`: la lista va numerada, este archivo no entra. */
  order?: number | null
  drag?: RowDrag
  onReveal?: () => void
  /** Abrir el archivo para leerlo; sin esto, la fila no lo ofrece. */
  onView?: () => void
  /** Volver a intentar con este archivo, después de un error. */
  onRetry?: () => void
  onRemove: () => void
}

export const FileRow = ({
  name,
  path,
  kind,
  size,
  status,
  output,
  error,
  locked,
  dimmed,
  note,
  order,
  drag,
  onReveal,
  onView,
  onRetry,
  onRemove,
}: FileRowProps) => {
  const t = useT()
  const Icon = icons[kind]

  let result: ReactNode = <span className="text-[13px] text-text-soft tabular-nums">{size}</span>
  if (status === 'working') {
    result = (
      <span className="flex items-center justify-end gap-2 text-[13px] text-text-soft tabular-nums">
        <Spinner />
        {size}
      </span>
    )
  } else if (status === 'done' && output?.size && output.ratio != null) {
    result = <SizeChange before={size} after={output.size} ratio={output.ratio} />
  } else if (status === 'done') {
    result = <span className="text-[13px] text-positive">{t('result.done')}</span>
  } else if (status === 'unchanged') {
    result = <span className="text-[13px] text-text-muted">{t(unchangedKey[kind])}</span>
  }
  // El error va debajo del nombre, entero: dice qué pasó y qué hacer.
  const failure = status === 'error' && error ? t(`error.${error}`) : null

  return (
    <li
      ref={drag?.rowRef}
      style={drag?.style}
      {...drag?.row}
      className={cn(
        'group relative flex min-h-12 items-center gap-3 border-b border-line bg-canvas py-2 pr-5 pl-5',
        drag?.dragging && 'z-10 shadow-float',
      )}
    >
      {drag && (
        <button
          type="button"
          ref={drag.handleRef}
          {...drag.handle}
          aria-label={t('files.move', name)}
          className={cn(
            'absolute top-1/2 left-0.5 flex h-8 w-4 -translate-y-1/2 cursor-grab items-center justify-center rounded-[4px] text-text-muted transition-opacity duration-100 group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing',
            // Al juntar, el orden importa: la manija queda a la vista.
            order === undefined && 'opacity-0',
          )}
        >
          <GripVertical className="size-3.5" aria-hidden />
        </button>
      )}
      <span
        className={cn(
          'flex min-w-0 flex-1 items-center gap-3 transition-opacity duration-150',
          status === 'waiting' && 'opacity-50',
        )}
      >
        {order !== undefined && (
          <span className="w-5 shrink-0 text-right text-[13px] text-text-muted tabular-nums">
            {order}
          </span>
        )}
        {failure ? (
          <CircleAlert className="size-[18px] shrink-0 stroke-[1.75] text-danger" aria-hidden />
        ) : (
          <Icon className="size-[18px] shrink-0 stroke-[1.75] text-text-muted" aria-hidden />
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <Tooltip content={path}>
            <span
              className={cn('flex min-w-0 text-[14px]', dimmed ? 'text-text-soft' : 'text-text')}
            >
              <FileName name={name} />
              {/* El ícono ya dice el tipo; el lector de pantalla lo escucha acá. */}
              <span className="sr-only">, {t(`kind.${kind}`)}</span>
            </span>
          </Tooltip>
          {failure ? (
            <span className="text-[13px] text-pretty text-danger">
              {failure}
              {error === 'codec' && (
                <a
                  href={codecStore(name)}
                  onClick={(event) => {
                    event.preventDefault()
                    openUrl(codecStore(name))
                  }}
                  className="ml-1.5 inline-flex items-center gap-0.5 rounded-[4px] whitespace-nowrap text-text underline underline-offset-2"
                >
                  {t('error.codec.store')}
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </a>
              )}
            </span>
          ) : output ? (
            <Tooltip content={output.name}>
              <span className="flex min-w-0 gap-1 text-[13px] text-text-soft">
                <span className="shrink-0">{t('files.savedAs')}</span>
                <FileName name={output.name} />
              </span>
            </Tooltip>
          ) : (
            note && <span className="truncate text-[13px] text-text-soft">{note}</span>
          )}
        </span>
        {/* Tan ancha como lo que muestra: el nombre se queda con el resto. */}
        <span className="max-w-52 shrink-0 text-right">{result}</span>
      </span>
      <span className="flex w-24 shrink-0 justify-end">
        {onView && (
          <Tooltip content={t(kind === 'table' ? 'table.view' : 'reader.view')} side="left">
            <IconButton label={t(kind === 'table' ? 'table.view' : 'reader.view')} onClick={onView}>
              <Eye />
            </IconButton>
          </Tooltip>
        )}
        {failure && onRetry && (
          <Tooltip content={t('files.retry')} side="left">
            <IconButton label={t('files.retry')} onClick={onRetry} disabled={locked}>
              <RotateCw />
            </IconButton>
          </Tooltip>
        )}
        {onReveal && (
          <Tooltip content={t('files.reveal')} side="left">
            <IconButton label={t('files.reveal')} onClick={onReveal}>
              <FolderOpen />
            </IconButton>
          </Tooltip>
        )}
        <Tooltip content={t('files.remove')} side="left">
          <IconButton label={t('files.remove')} onClick={onRemove} disabled={locked}>
            <X />
          </IconButton>
        </Tooltip>
      </span>
    </li>
  )
}
