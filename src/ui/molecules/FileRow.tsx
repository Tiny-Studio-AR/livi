import { FileText, Image, Type, X } from 'lucide-react'
import type { FileInfo, FileKind } from '@/lib/ipc'
import { useT } from '@/lib/i18n'
import { IconButton, Tooltip } from '@/ui/atoms'

const icons: Record<FileKind, typeof FileText> = {
  image: Image,
  pdf: FileText,
  text: Type,
}

type FileRowProps = {
  file: FileInfo
  size: string
  onRemove: () => void
}

export const FileRow = ({ file, size, onRemove }: FileRowProps) => {
  const t = useT()
  const Icon = icons[file.kind]
  return (
    <li className="flex h-12 items-center gap-3 border-b border-line px-5">
      <Icon className="size-[18px] shrink-0 stroke-[1.75] text-text-muted" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[13px] text-text" title={file.path}>
        {file.name}
      </span>
      <span className="w-16 shrink-0 text-[12px] text-text-muted">{t(`kind.${file.kind}`)}</span>
      <span className="w-20 shrink-0 text-right text-[12px] text-text-soft tabular-nums">
        {size}
      </span>
      <Tooltip content={t('files.remove')} side="left">
        <IconButton label={t('files.remove')} onClick={onRemove}>
          <X />
        </IconButton>
      </Tooltip>
    </li>
  )
}
