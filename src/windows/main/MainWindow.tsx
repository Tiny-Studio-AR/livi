import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { open } from '@tauri-apps/plugin-dialog'
import { formatBytes } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { inspectFiles, launchFiles, type FileInfo } from '@/lib/ipc'
import { findUpdate } from '@/lib/update'
import { Button } from '@/ui/atoms'
import { Credit, DropZone, UpdateBar } from '@/ui/molecules'
import { FileList } from '@/ui/organisms'
import { AppLayout } from '@/ui/templates/AppLayout'

const extensions = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'avif', 'txt', 'md']

export const MainWindow = ({ locale }: { locale: string }) => {
  const t = useT()
  const [files, setFiles] = useState<FileInfo[]>([])
  const [skipped, setSkipped] = useState(0)
  const [over, setOver] = useState(false)
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)

  const add = useCallback(async (paths: string[]) => {
    if (!paths.length) return
    const result = await inspectFiles(paths)
    setSkipped(result.skipped)
    setFiles((current) => {
      const known = new Set(current.map((file) => file.path))
      return [...current, ...result.files.filter((file) => !known.has(file.path))]
    })
  }, [])

  useEffect(() => {
    const off = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === 'enter' || payload.type === 'over') setOver(true)
      if (payload.type === 'leave') setOver(false)
      if (payload.type === 'drop') {
        setOver(false)
        add(payload.paths)
      }
    })
    return () => {
      off.then((fn) => fn())
    }
  }, [add])

  useEffect(() => {
    launchFiles().then(add)
    const off = listen<string[]>('open-files', ({ payload }) => add(payload))
    return () => {
      off.then((fn) => fn())
    }
  }, [add])

  useEffect(() => {
    findUpdate().then((update) => setUpdateVersion(update?.version ?? null))
  }, [])

  const pick = async () => {
    const picked = await open({
      multiple: true,
      filters: [{ name: t('picker.filter'), extensions }],
    })
    if (picked) add(picked)
  }

  const clear = () => {
    setFiles([])
    setSkipped(0)
  }

  const total = files.reduce((sum, file) => sum + file.bytes, 0)
  const count = files.length === 1 ? t('files.count.one') : t('files.count.many', files.length)
  const skippedNote =
    skipped === 0 ? null : skipped === 1 ? t('files.skipped.one') : t('files.skipped.many', skipped)

  return (
    <AppLayout
      banner={updateVersion && <UpdateBar version={updateVersion} />}
      highlighted={over}
      header={
        files.length > 0 && (
          <>
            <span className="text-[13px] text-text-soft tabular-nums">
              {count} · {formatBytes(total, locale)}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={clear}>
                {t('files.clear')}
              </Button>
              <Button icon={<Plus className="size-4" />} onClick={pick}>
                {t('files.add')}
              </Button>
            </div>
          </>
        )
      }
      footer={
        <>
          <span className="min-w-0 truncate text-[12px] text-text-soft" role="status">
            {skippedNote}
          </span>
          <Credit />
        </>
      }
    >
      {files.length === 0 ? (
        <DropZone over={over} onPick={pick} />
      ) : (
        <FileList
          files={files}
          locale={locale}
          onRemove={(path) => setFiles((current) => current.filter((file) => file.path !== path))}
        />
      )}
    </AppLayout>
  )
}
