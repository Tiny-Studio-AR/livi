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
      const after = file.bytesAfter
      // La diferencia de peso solo dice algo en imágenes.
      const weighed = file.kind === 'image' && after != null
      const output = outputPath
        ? {
            name: baseName(outputPath),
            size: weighed ? formatBytes(after, locale) : undefined,
            ratio: weighed && file.bytes > 0 ? after / file.bytes : undefined,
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
