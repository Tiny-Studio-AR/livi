import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { open } from '@tauri-apps/plugin-dialog'
import { revealItemInDir } from '@tauri-apps/plugin-opener'
import { formatBytes } from '@/lib/format'
import {
  defaultSettings,
  goalsFor,
  touches,
  type Counts,
  type Goal,
  type Settings,
} from '@/lib/goals'
import { stepsFor } from '@/lib/goalSteps'
import { useT } from '@/lib/i18n'
import { launchFiles, type FileKind, type Launch } from '@/lib/ipc'
import { findUpdate } from '@/lib/update'
import { Button, Select } from '@/ui/atoms'
import { Credit, DropZone, EmptyQueue, Logo, OptionField, UpdateBar } from '@/ui/molecules'
import { FileList, GoalPanel, PageGrid } from '@/ui/organisms'
import { AppLayout } from '@/ui/templates/AppLayout'
import { useFileQueue } from './useFileQueue'
import { usePdfPages } from './usePdfPages'

const extensions = [
  'pdf',
  'jpg',
  'jpeg',
  'jfif',
  'jpe',
  'png',
  'webp',
  'bmp',
  'gif',
  'tif',
  'tiff',
  'txt',
  'md',
]

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path

export const MainWindow = ({ locale }: { locale: string }) => {
  const t = useT()
  const queue = useFileQueue()
  const { add, forget } = queue
  const [over, setOver] = useState(false)
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [settings, setSettings] = useState(defaultSettings)
  const [pickedGoal, setPickedGoal] = useState<Goal | null>(null)
  // El objetivo de la última tarea: decide qué se dice al terminar.
  const [ran, setRan] = useState<Goal | null>(null)
  const [pickedPdf, setPickedPdf] = useState<string | null>(null)
  // El PDF cuyas páginas se abrieron: sigue cargado al pasar por otro objetivo.
  const [openedPdf, setOpenedPdf] = useState<string | null>(null)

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

  // "Comprimir con Livi" del Explorador: los archivos llegan con la orden de comprimir.
  const [autoCompress, setAutoCompress] = useState(false)
  const receive = useCallback(
    async (launch: Launch) => {
      await add(launch.files)
      if (launch.compress && launch.files.length) setAutoCompress(true)
    },
    [add],
  )

  useEffect(() => {
    launchFiles().then(receive)
    const off = listen('open-files', () => launchFiles().then(receive))
    return () => {
      off.then((fn) => fn())
    }
  }, [receive])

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

  const { files, running, cancelled, progress, saved, failed, hasResults, skipped, firstOutput } =
    queue
  const count = (kind: FileKind) => files.filter((file) => file.kind === kind).length
  const counts: Counts = { image: count('image'), pdf: count('pdf'), text: count('text') }
  const goals = goalsFor(counts)
  const goal = pickedGoal && goals.includes(pickedGoal) ? pickedGoal : (goals[0] ?? null)
  const editing = goal === 'pages'
  const pdfs = files.filter((file) => file.kind === 'pdf')
  const pagesFile = pdfs.find((file) => file.path === pickedPdf) ?? pdfs[0]
  const editedPath = editing ? pagesFile?.path : pdfs.find((file) => file.path === openedPdf)?.path
  const pages = usePdfPages(editedPath ?? null)
  const total = files.reduce((sum, file) => sum + file.bytes, 0)
  const fileCount = files.length === 1 ? t('files.count.one') : t('files.count.many', files.length)

  useEffect(() => {
    if (editing && pagesFile) setOpenedPdf(pagesFile.path)
  }, [editing, pagesFile])

  // Comprime con lo que menos cambia el archivo: mismo formato y tamaño en
  // imágenes, buena calidad en PDF. Después se puede elegir otra cosa y repetir.
  useEffect(() => {
    if (!autoCompress || running || !files.length) return
    setAutoCompress(false)
    const gentle: Settings = { ...settings, preset: 'weight', level: 'balanced' }
    setSettings(gentle)
    setPickedGoal('shrink')
    setRan('shrink')
    queue.run(...stepsFor('shrink', gentle))
  }, [autoCompress, running, files.length, settings, queue])

  // Cambiar lo que se quiere hacer deja de lado los resultados anteriores.
  const pickGoal = (next: Goal) => {
    forget()
    setPickedGoal(next)
  }
  const changeSettings = (next: Settings) => {
    forget()
    setSettings(next)
  }
  const reveal = (path: string) => revealItemInDir(path).catch(() => undefined)
  const run = () => {
    if (!goal || goal === 'pages') return
    setRan(goal)
    queue.run(...stepsFor(goal, settings))
  }

  const weightText = () => {
    if (saved >= 1024) return t('result.saved', formatBytes(saved, locale))
    if (saved < 0) return t('result.grew', formatBytes(-saved, locale))
    return saved > 0 ? t('result.barely') : t('result.same')
  }
  const doneText = () => {
    switch (ran) {
      case 'join':
        return t('result.merged', baseName(firstOutput ?? ''))
      case 'convert':
        return firstOutput ? t('result.converted') : t('result.none.markdown')
      case 'shrink':
        // Nada se guardó: se dice, y si hay otra opción para probar, cuál.
        if (!firstOutput) {
          return counts.pdf ? t(`result.none.${settings.level}`) : t('result.none.light')
        }
        return weightText()
      case 'resize':
        return weightText()
      default:
        return t('result.same')
    }
  }
  const failedText = failed === 1 ? t('result.failed.one') : t('result.failed.many', failed)
  // Lo que salió bien y lo que no, los dos a la vista.
  const resultText = () =>
    failed === 0 ? doneText() : firstOutput ? `${doneText()} ${failedText}` : failedText

  const pagesStatus = () => {
    if (pages.failed) return { summary: t('pages.failed'), ready: false }
    if (!pages.kept.length) return { summary: t('describe.pagesEmpty'), ready: false }
    if (!pages.changed) return { summary: t('describe.pagesSame'), ready: false }
    return { summary: t('describe.pages'), ready: !pages.saving }
  }
  const pagesResult = pages.result
    ? 'error' in pages.result
      ? t(`error.${pages.result.error}`)
      : t('result.savedAs', baseName(pages.result.path))
    : null
  const savedPdf = pages.result && 'path' in pages.result ? pages.result.path : null

  const pdfField: ReactNode = pdfs.length > 1 && pagesFile && (
    <OptionField label={t('field.file')}>
      <Select
        label={t('field.file')}
        value={pagesFile.path}
        options={pdfs.map((file) => ({ value: file.path, label: file.name }))}
        onValueChange={setPickedPdf}
      />
    </OptionField>
  )

  const revealFirst = firstOutput ? () => reveal(firstOutput) : undefined
  const result = editing
    ? pagesResult
      ? { text: pagesResult, onReveal: savedPdf ? () => reveal(savedPdf) : undefined }
      : null
    : cancelled
      ? {
          text: t(firstOutput ? 'result.cancelledKept' : 'result.cancelled'),
          onReveal: revealFirst,
        }
      : hasResults
        ? { text: resultText(), onReveal: revealFirst }
        : null

  const notice =
    skipped === 1 ? t('files.skipped.one') : skipped > 1 ? t('files.skipped.many', skipped) : null
  const kept = pages.kept.length
  const pageCount =
    kept === pages.items.length
      ? t('pages.count', kept)
      : t('pages.countKept', { done: kept, total: pages.items.length })

  return (
    <AppLayout
      banner={updateVersion && <UpdateBar version={updateVersion} />}
      highlighted={over}
      brand={<Logo />}
      side={<DropZone over={over} disabled={running} secondary={files.length > 0} onPick={pick} />}
      header={
        files.length === 0 ? (
          <span className="text-[13px] text-text-muted">{t('files.none')}</span>
        ) : (
          <>
            <span className="min-w-0 truncate text-[13px] text-text-soft tabular-nums">
              {editing && pagesFile
                ? `${pagesFile.name} · ${pageCount}`
                : `${fileCount} · ${formatBytes(total, locale)}`}
            </span>
            <span className="flex shrink-0 gap-1">
              {editing && (
                <>
                  <Button variant="ghost" onClick={pages.turnAll} disabled={pages.saving || !kept}>
                    {t('pages.turnAll')}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={pages.reset}
                    disabled={!pages.changed || pages.saving}
                  >
                    {t('pages.reset')}
                  </Button>
                </>
              )}
              <Button variant="ghost" onClick={queue.clear} disabled={running}>
                {t('files.clear')}
              </Button>
            </span>
          </>
        )
      }
      panel={
        goal && (
          <GoalPanel
            goals={goals}
            goal={goal}
            counts={counts}
            settings={settings}
            turnsPng={files.some(
              (file) => file.kind === 'image' && /\.(bmp|gif|tiff?)$/i.test(file.name),
            )}
            running={editing ? pages.saving : running}
            progress={progress}
            pages={editing ? { ...pagesStatus(), field: pdfField } : undefined}
            result={result}
            onGoal={pickGoal}
            onSettings={changeSettings}
            onRun={editing ? pages.save : run}
            onCancel={queue.cancel}
          />
        )
      }
      footer={
        <>
          <span className="min-w-0 truncate text-[12px] text-text-soft" role="status">
            {notice}
          </span>
          <Credit />
        </>
      }
    >
      {files.length === 0 ? (
        <EmptyQueue />
      ) : editing && pages.failed ? (
        <p className="m-0 flex h-full items-center justify-center px-8 text-center text-[13px] text-pretty text-text-soft">
          {t('pages.failed')}
        </p>
      ) : editing ? (
        <PageGrid
          items={pages.items}
          sizes={pages.sizes}
          thumbs={pages.thumbs}
          onNeed={pages.need}
          loadLarge={pages.loadLarge}
          onItems={pages.move}
          onTurn={pages.turn}
          onToggle={pages.toggle}
        />
      ) : (
        <FileList
          files={files}
          locale={locale}
          locked={running}
          active={(kind) => goal !== null && touches(goal, kind)}
          onMove={queue.move}
          onReveal={reveal}
          onRemove={queue.remove}
        />
      )}
    </AppLayout>
  )
}
