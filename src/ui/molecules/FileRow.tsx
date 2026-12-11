import type { ReactNode } from 'react'
import { FileText, FolderOpen, Image, Type, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { FileKind } from '@/lib/ipc'
import { useT } from '@/lib/i18n'
import type { JobError, JobStatus } from '@/lib/jobs'
import { IconButton, Spinner, Tooltip } from '@/ui/atoms'
import { SizeChange } from './SizeChange'

const icons: Record<FileKind, typeof FileText> = {
  image: Image,
  pdf: FileText,
  text: Type,
}

/** Por qué no se guardó nada, según el tipo de archivo. */
const unchangedKey = {
  image: 'result.unchanged',
  pdf: 'result.pdfUnchanged',
  text: 'result.alreadyMarkdown',
} as const

type FileRowProps = {
  name: string
  path: string
  kind: FileKind
  size: string
  status?: JobStatus
  /** Sin 
atio no se muestra la diferencia de peso (unir, separar, rotar). */
  output?: { name: string; size?: string; ratio?: number }
  error?: JobError | null
  locked: boolean
  onReveal?: () => void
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
  onReveal,
  onRemove,
}: FileRowProps) => {
  const t = useT()
  const Icon = icons[kind]

  let result: ReactNode = <span className="text-[12px] text-text-soft tabular-nums">{size}</span>
  if (status === 'working') {
    result = (
      <span className="flex items-center justify-end gap-2 text-[12px] text-text-soft tabular-nums">
        <Spinner />
        {size}
      </span>
    )
  } else if (status === 'done' && output?.size && output.ratio != null) {
    result = <SizeChange before={size} after={output.size} ratio={output.ratio} />
  } else if (status === 'done') {
    result = <span className="text-[12px] text-positive">{t('result.done')}</span>
  } else if (status === 'unchanged') {
    result = <span className="text-[12px] text-text-muted">{t(unchangedKey[kind])}</span>
  } else if (status === 'error' && error) {
    result = (
      <span className="block truncate text-[12px] text-danger" title={t(`error.${error}`)}>
        {t(`error.${error}`)}
      </span>
    )
  }

  return (
    <li
      className={cn(
        'flex min-h-12 items-center gap-3 border-b border-line px-5 py-2 transition-opacity duration-150',
        status === 'waiting' && 'opacity-60',
      )}
    >
      <Icon className="size-[18px] shrink-0 stroke-[1.75] text-text-muted" aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13px] text-text" title={path}>
          {name}
          {/* El ícono ya dice el tipo; el lector de pantalla lo escucha acá. */}
          <span className="sr-only">, {t(`kind.${kind}`)}</span>
        </span>
        {output && (
          <span className="truncate text-[12px] text-text-muted" title={output.name}>
            {output.name}
          </span>
        )}
      </span>
      <span className="w-36 shrink-0 text-right @md:w-44 @xl:w-52">{result}</span>
      <span className="flex w-16 shrink-0 justify-end">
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
