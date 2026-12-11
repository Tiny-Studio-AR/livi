import { useEffect, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { open } from '@tauri-apps/plugin-dialog'
import { revealItemInDir } from '@tauri-apps/plugin-opener'
import { formatBytes } from '@/lib/format'
import { useT } from '@/lib/i18n'
import { defaultChoice, optionsFor, type ImageAction, type ImageChoice } from '@/lib/imageActions'
import { launchFiles, type FileKind } from '@/lib/ipc'
import { mergePdfs, processImages, processPdfs, toMarkdown } from '@/lib/jobs'
import { defaultPdfChoice, type PdfAction, type PdfChoice } from '@/lib/pdfActions'
import { findUpdate } from '@/lib/update'
import { Button, Segmented, Select } from '@/ui/atoms'
import { Credit, DropZone, OptionField, UpdateBar } from '@/ui/molecules'
import { FileList, ImagePanel, PageGrid, PdfPanel, TextPanel } from '@/ui/organisms'
import { AppLayout } from '@/ui/templates/AppLayout'
import { useFileQueue } from './useFileQueue'
import { usePdfPages } from './usePdfPages'

const extensions = [
  'pdf',
  'jpg',
  'jpeg',
  'jfif',
  'png',
  'webp',
  'bmp',
  'gif',
  'tif',
  'tiff',
  'txt',
  'md',
]

export const MainWindow = ({ locale }: { locale: string }) => {
  const t = useT()
  const queue = useFileQueue()
  const { add } = queue
  const [over, setOver] = useState(false)
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [choices, setChoices] = useState(defaultChoice)
  const [action, setAction] = useState<ImageAction>('compress')
  const choice = choices[action]
  const [pdfChoices, setPdfChoices] = useState(defaultPdfChoice)
  const [pdfAction, setPdfAction] = useState<PdfAction | null>(null)
  const [pickedMode, setPickedMode] = useState<FileKind | null>(null)
  const [ranPdf, setRanPdf] = useState<PdfAction | null>(null)
  const [pickedPdf, setPickedPdf] = useState<string | null>(null)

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

  const { forget } = queue
  const setChoice = (next: ImageChoice) => {
    forget()
    setChoices((current) => ({ ...current, [next.action]: next }))
  }
  const pickAction = (next: ImageAction) => {
    forget()
    setAction(next)
  }
  const pickPdfAction = (next: PdfAction) => {
    forget()
    setPdfAction(next)
  }
  const pickMode = (next: FileKind) => {
    forget()
    setPickedMode(next)
  }
  const reveal = (path: string) => revealItemInDir(path).catch(() => undefined)
  const setPdfChoice = (next: PdfChoice) => {
    forget()
    setPdfAction(next.action)
    setPdfChoices((current) => ({ ...current, [next.action]: next }))
  }
  const { files, running, progress, saved, failed, hasResults, skipped, lastKind, firstOutput } =
    queue
  const images = files.filter((file) => file.kind === 'image')
  const pdfs = files.filter((file) => file.kind === 'pdf')
  // Con dos o más PDF lo más probable es unirlos; con uno, ver sus páginas.
  const pdfChoice = pdfChoices[pdfAction ?? (pdfs.length >= 2 ? 'merge' : 'pages')]
  const texts = files.filter((file) => file.kind === 'text')
  const byKind: Record<FileKind, number> = {
    image: images.length,
    pdf: pdfs.length,
    text: texts.length,
  }
  const kinds = (['image', 'pdf', 'text'] as const).filter((kind) => byKind[kind] > 0)
  const mode: FileKind | null =
    pickedMode && byKind[pickedMode] > 0 ? pickedMode : (kinds[0] ?? null)
  const editing = mode === 'pdf' && pdfChoice.action === 'pages'
  const pagesFile = pdfs.find((file) => file.path === pickedPdf) ?? pdfs[0]
  const pages = usePdfPages(editing && pagesFile ? pagesFile.path : null)
  const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path
  const total = files.reduce((sum, file) => sum + file.bytes, 0)
  const count = files.length === 1 ? t('files.count.one') : t('files.count.many', files.length)

  const runPdf = () => {
    setRanPdf(pdfChoice.action)
    const start =
      pdfChoice.action === 'markdown'
        ? toMarkdown
        : pdfChoice.action === 'merge'
          ? mergePdfs
          : processPdfs(
              pdfChoice.action === 'rotate'
                ? { kind: 'rotate', turn: pdfChoice.turn }
                : { kind: 'split' },
            )
    queue.run('pdf', start)
  }

  const modeField: ReactNode = kinds.length > 1 && (
    <OptionField label={t('mode.label')}>
      <Segmented
        label={t('mode.label')}
        value={mode ?? 'image'}
        options={kinds.map((kind) => ({ value: kind, label: t(`mode.${kind}`, byKind[kind]) }))}
        onValueChange={pickMode}
      />
    </OptionField>
  )

  const pdfResult = () => {
    if (ranPdf === 'merge' && firstOutput)
      return t('result.merged', firstOutput.split(/[\\/]/).pop() ?? '')
    if (ranPdf === 'split') return t('result.split')
    if (ranPdf === 'markdown') return t('result.markdown')
    return t('result.same')
  }
  const imageResult = () =>
    saved > 0
      ? t('result.saved', formatBytes(saved, locale))
      : saved < 0
        ? t('result.grew', formatBytes(-saved, locale))
        : t('result.same')

  const pagesStatus = () => {
    if (pages.failed) return { summary: t('pages.failed'), ready: false }
    if (!pages.kept.length) return { summary: t('pdf.describe.pagesEmpty'), ready: false }
    if (!pages.changed) return { summary: t('pdf.describe.pagesSame'), ready: false }
    return { summary: t('pdf.describe.pages'), ready: !pages.saving }
  }
  const pagesResult = pages.result
    ? 'error' in pages.result
      ? t(`error.${pages.result.error}`)
      : t('result.savedAs', baseName(pages.result.path))
    : null
  const savedPdf = pages.result && 'path' in pages.result ? pages.result.path : null

  const pdfField: ReactNode = editing && pdfs.length > 1 && pagesFile && (
    <OptionField label={t('pdf.file.label')}>
      <Select
        label={t('pdf.file.label')}
        value={pagesFile.path}
        options={pdfs.map((file) => ({ value: file.path, label: file.name }))}
        onValueChange={setPickedPdf}
      />
    </OptionField>
  )

  const status = editing
    ? pagesResult
    : hasResults
      ? failed > 0 && !firstOutput
        ? failed === 1
          ? t('result.failed.one')
          : t('result.failed.many', failed)
        : lastKind === 'pdf'
          ? pdfResult()
          : lastKind === 'text'
            ? t('result.markdown')
            : imageResult()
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
            <span className="min-w-0 truncate text-[13px] text-text-soft tabular-nums">
              {editing && pagesFile
                ? `${pagesFile.name} · ${t('pages.count', pages.items.length)}`
                : `${count} · ${formatBytes(total, locale)}`}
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
        mode === 'image' ? (
          <ImagePanel
            before={modeField}
            choice={choice}
            count={images.length}
            running={running}
            progress={progress}
            onAction={pickAction}
            onChoice={setChoice}
            onRun={() => queue.run('image', processImages(optionsFor(choice)))}
          />
        ) : mode === 'pdf' ? (
          <PdfPanel
            before={modeField}
            choice={pdfChoice}
            count={pdfs.length}
            running={editing ? pages.saving : running}
            progress={progress}
            onAction={pickPdfAction}
            onChoice={setPdfChoice}
            after={pdfField}
            status={editing ? pagesStatus() : undefined}
            onRun={editing ? pages.save : runPdf}
          />
        ) : mode === 'text' ? (
          <TextPanel
            before={modeField}
            count={texts.length}
            running={running}
            progress={progress}
            onRun={() => queue.run('text', toMarkdown)}
          />
        ) : null
      }
      footer={
        <>
          <span
            className="flex min-w-0 items-center gap-3 text-[12px] text-text-soft"
            role="status"
          >
            <span className="truncate">{status}</span>
            {editing && savedPdf && (
              <Button size="sm" variant="ghost" onClick={() => reveal(savedPdf)}>
                {t('result.reveal')}
              </Button>
            )}
            {!editing && hasResults && firstOutput && (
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
      ) : editing ? (
        <PageGrid
          items={pages.items}
          sizes={pages.sizes}
          thumbs={pages.thumbs}
          onItems={pages.move}
          onTurn={pages.turn}
          onToggle={pages.toggle}
        />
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
