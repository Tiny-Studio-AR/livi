import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { open } from '@tauri-apps/plugin-dialog'
import { revealItemInDir } from '@tauri-apps/plugin-opener'
import { formatBytes } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { defaultChoice, optionsFor, type ImageAction, type ImageChoice } from '@/lib/imageActions'
import { launchFiles } from '@/lib/ipc'
import { findUpdate } from '@/lib/update'
import { Button } from '@/ui/atoms'
import { Credit, DropZone, UpdateBar } from '@/ui/molecules'
import { FileList, ImagePanel } from '@/ui/organisms'
import { AppLayout } from '@/ui/templates/AppLayout'
import { useFileQueue } from './useFileQueue'

const extensions = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'txt', 'md']

export const MainWindow = ({ locale }: { locale: string }) => {
  const t = useT()
  const queue = useFileQueue()
  const { add } = queue
  const [over, setOver] = useState(false)
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [choices, setChoices] = useState(defaultChoice)
  const [action, setAction] = useState<ImageAction>('compress')
  const choice = choices[action]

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
    const off = listen('open-files', () => launchFiles().then(add))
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

  const setChoice = (next: ImageChoice) =>
    setChoices((current) => ({ ...current, [next.action]: next }))
  const reveal = (path: string) => revealItemInDir(path).catch(() => undefined)

  const { files, images, running, progress, saved, hasResults, skipped } = queue
  const total = files.reduce((sum, file) => sum + file.bytes, 0)
  const count = files.length === 1 ? t('files.count.one') : t('files.count.many', files.length)
  const firstOutput = images.find((file) => file.outputPath)?.outputPath

  const status = hasResults
    ? saved > 0
      ? t('result.saved', formatBytes(saved, locale))
      : saved < 0
        ? t('result.grew', formatBytes(-saved, locale))
        : t('result.same')
    : skipped === 1
      ? t('files.skipped.one')
      : skipped > 1
        ? t('files.skipped.many', skipped)
        : null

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
              <Button variant="ghost" onClick={queue.clear} disabled={running}>
                {t('files.clear')}
              </Button>
              <Button icon={<Plus className="size-4" />} onClick={pick} disabled={running}>
                {t('files.add')}
              </Button>
            </div>
          </>
        )
      }
      panel={
        images.length > 0 && (
          <ImagePanel
            choice={choice}
            count={images.length}
            running={running}
            progress={progress}
            onAction={setAction}
            onChoice={setChoice}
            onRun={() => queue.runImages(optionsFor(choice))}
          />
        )
      }
      footer={
        <>
          <span
            className="flex min-w-0 items-center gap-3 text-[12px] text-text-soft"
            role="status"
          >
            <span className="truncate">{status}</span>
            {hasResults && firstOutput && (
              <Button size="sm" variant="ghost" onClick={() => reveal(firstOutput)}>
                {t('result.reveal')}
              </Button>
            )}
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
          locked={running}
          onReveal={reveal}
          onRemove={queue.remove}
        />
      )}
    </AppLayout>
  )
}
