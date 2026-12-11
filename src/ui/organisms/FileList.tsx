import type { FileInfo } from '@/lib/ipc'
import { formatBytes } from '@/lib/format'
import { FileRow } from '@/ui/molecules'

type FileListProps = {
  files: FileInfo[]
  locale: string
  onRemove: (path: string) => void
}

export const FileList = ({ files, locale, onRemove }: FileListProps) => (
  <ul className="m-0 list-none p-0">
    {files.map((file) => (
      <FileRow
        key={file.path}
        file={file}
        size={formatBytes(file.bytes, locale)}
        onRemove={() => onRemove(file.path)}
      />
    ))}
  </ul>
)
