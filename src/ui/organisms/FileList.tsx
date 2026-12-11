import { formatBytes } from '@/lib/format'
import type { FileEntry } from '@/lib/jobs'
import { FileRow } from '@/ui/molecules'

type FileListProps = {
  files: FileEntry[]
  locale: string
  locked: boolean
  onReveal: (path: string) => void
  onRemove: (path: string) => void
}

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path

export const FileList = ({ files, locale, locked, onReveal, onRemove }: FileListProps) => (
  <ul className="m-0 list-none p-0">
    {files.map((file) => {
      const outputPath = file.outputPath
      const output =
        outputPath && file.bytesAfter != null
          ? {
              name: baseName(outputPath),
              size: formatBytes(file.bytesAfter, locale),
              ratio: file.bytes > 0 ? file.bytesAfter / file.bytes : 1,
            }
          : undefined
      return (
        <FileRow
          key={file.path}
          name={file.name}
          path={file.path}
          kind={file.kind}
          size={formatBytes(file.bytes, locale)}
          status={file.status}
          output={output}
          error={file.error}
          locked={locked}
          onReveal={outputPath ? () => onReveal(outputPath) : undefined}
          onRemove={() => onRemove(file.path)}
        />
      )
    })}
  </ul>
)
