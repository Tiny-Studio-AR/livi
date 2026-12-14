import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Printer,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { Goal } from '@/lib/goals'
import { useT } from '@/lib/i18n'
import { stepZoom, type ReaderZoom } from '@/lib/reader'
import { shortcutOf } from '@/lib/shortcuts'
import { IconButton, Spinner, TextField, Tooltip } from '@/ui/atoms'
import { MenuButton, PrintSheet } from '@/ui/molecules'
import { PdfReader } from '@/ui/organisms'
import { ReaderLayout } from '@/ui/templates/ReaderLayout'
import { usePdfReader, type Found } from './usePdfReader'

/** Lo que se puede hacer con un PDF solo, en el orden de la lista de objetivos. */
const tools: Goal[] = ['write', 'pages', 'shrink', 'convert', 'unmark']

/** Más resultados que esto no se cuentan uno por uno. */
const MANY = 500

type ReaderViewProps = {
  path: string
  name: string
  onBack: () => void
  /** Pasar a una herramienta con este PDF. */
  onTool: (goal: Goal) => void
}

/** Un PDF abierto para leer, buscar, copiar texto e imprimir. */
export const ReaderView = ({ path, name, onBack, onTool }: ReaderViewProps) => {
  const t = useT()
  const reader = usePdfReader(path)
  const { sizes, find, stopFinding, drawForPrint } = reader
  const total = sizes?.length ?? 0

  const [zoom, setZoom] = useState<ReaderZoom>('fit')
  const [percent, setPercent] = useState(100)
  const percentNow = useRef(percent)
  percentNow.current = percent
  const zoomBy = useCallback((step: 1 | -1) => setZoom(stepZoom(percentNow.current, step)), [])
  const toggleZoom = () => setZoom((now) => (now === 'fit' ? 100 : 'fit'))

  const [page, setPage] = useState(0)
  const pageNow = useRef(page)
  pageNow.current = page
  const [pageDraft, setPageDraft] = useState<string | null>(null)
  const [jump, setJump] = useState<{ page: number; key: number } | null>(null)
  const goTo = (target: number) =>
    setJump({ page: Math.max(0, Math.min(total - 1, target)), key: Date.now() })
  const goToTyped = () => {
    const typed = Number(pageDraft)
    if (pageDraft && typed >= 1) goTo(typed - 1)
    setPageDraft(null)
  }

  // Al abrir, las flechas y Re Pág ya mueven las hojas.
  const ready = total > 0
  useEffect(() => {
    if (ready) document.querySelector<HTMLElement>('[data-reader]')?.focus({ preventScroll: true })
  }, [ready])

  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [reading, setReading] = useState<number | null>(null)
  const [current, setCurrent] = useState<number | null>(null)

  useEffect(() => {
    const wanted = query.trim()
    setFound(null)
    setCurrent(null)
    setReading(null)
    if (!wanted || !sizes) {
      stopFinding()
      return
    }
    let live = true
    const timer = setTimeout(() => {
      find(wanted, (at) => live && setReading(at)).then((result) => {
        if (!live || !result) return
        setReading(null)
        setFound(result)
        // El primero a partir de la página que se está leyendo.
        const after = result.hits.findIndex((hit) => hit.page >= pageNow.current)
        setCurrent(result.hits.length ? Math.max(0, after) : null)
      })
    }, 200)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, sizes, find, stopFinding])

  const hits = found?.hits ?? []
  const step = (by: 1 | -1) => {
    if (!hits.length) return
    setCurrent((now) => ((now ?? -1) + by + hits.length) % hits.length)
  }
  const openFind = () => {
    setFinding(true)
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLInputElement>('[data-reader-find]')
      field?.focus()
      field?.select()
    })
  }
  const closeFind = () => {
    setFinding(false)
    setQuery('')
    document.querySelector<HTMLElement>('[data-reader]')?.focus({ preventScroll: true })
  }

  const [printing, setPrinting] = useState<number | null>(null)
  const [printFailed, setPrintFailed] = useState(false)
  const [sheet, setSheet] = useState<string[] | null>(null)
  const sheetNow = useRef(sheet)
  sheetNow.current = sheet
  const leaving = useRef(false)
  useEffect(() => {
    if (!printFailed) return
    const timer = setTimeout(() => setPrintFailed(false), 5000)
    return () => clearTimeout(timer)
  }, [printFailed])

  const print = async () => {
    if (printing !== null || sheet || !sizes) return
    setPrintFailed(false)
    setPrinting(0)
    const urls = await drawForPrint(setPrinting, () => leaving.current)
    if (leaving.current) return
    setPrinting(null)
    if (urls) setSheet(urls)
    else setPrintFailed(true)
  }

  // Las hojas tienen que estar listas antes de abrir el diálogo de Windows.
  useEffect(() => {
    if (!sheet) return
    let live = true
    const done = () => {
      if (!live) return
      live = false
      sheet.forEach((url) => URL.revokeObjectURL(url))
      setSheet(null)
    }
    const images = [...document.querySelectorAll<HTMLImageElement>('.print-sheet img')]
    let shown = true
    Promise.all(images.map((image) => image.decode().catch(() => undefined))).then(() => {
      if (!shown || !live) return
      window.addEventListener('afterprint', done, { once: true })
      window.print()
    })
    return () => {
      shown = false
      window.removeEventListener('afterprint', done)
    }
  }, [sheet])

  useEffect(() => {
    leaving.current = false
    return () => {
      leaving.current = true
      sheetNow.current?.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  const onKey = (event: KeyboardEvent) => {
    const target = event.target instanceof HTMLElement ? event.target : null
    const typing = !!target?.closest('input, textarea')
    const shortcut = shortcutOf(event, typing)
    if (!shortcut || document.querySelector('[role="menu"], [role="dialog"]')) return
    switch (shortcut) {
      case 'find':
        event.preventDefault()
        openFind()
        break
      case 'print':
        event.preventDefault()
        print()
        break
      case 'zoomIn':
      case 'zoomOut':
        event.preventDefault()
        zoomBy(shortcut === 'zoomIn' ? 1 : -1)
        break
      case 'zoomFit':
        event.preventDefault()
        setZoom('fit')
        break
      case 'unselect':
        if (finding) closeFind()
        else window.getSelection()?.removeAllRanges()
        break
      case 'previous':
      case 'next':
        // Sobre las hojas, Re Pág y Av Pág mueven como siempre.
        if (target?.closest('[data-reader]')) return
        event.preventDefault()
        goTo(page + (shortcut === 'next' ? 1 : -1))
        break
    }
  }
  const keyNow = useRef(onKey)
  keyNow.current = onKey
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyNow.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const pageLabel = useCallback((at: number) => t('reader.page', at + 1), [t])
  const zoomHint = zoom === 'fit' ? t('reader.zoom.fit') : t('reader.zoom.size')
  const separator = <span aria-hidden className="mx-1.5 h-5 w-px bg-line" />

  const bar = (
    <>
      <Tooltip content={t('reader.back')}>
        <IconButton label={t('reader.back')} onClick={onBack}>
          <ArrowLeft />
        </IconButton>
      </Tooltip>
      <h1 title={name} className="m-0 min-w-0 flex-1 truncate pl-1 text-[14px] font-semibold">
        {name}
      </h1>
      {ready && (
        <div className="flex shrink-0 items-center gap-1 text-[13px] text-text-soft tabular-nums">
          {total > 1 && (
            <>
              <label className="flex items-center gap-1.5">
                <span>{t('write.pageLabel')}</span>
                <input
                  value={pageDraft ?? String(page + 1)}
                  inputMode="numeric"
                  maxLength={5}
                  onChange={(event) => setPageDraft(event.target.value.replace(/\D/g, ''))}
                  onFocus={(event) => event.currentTarget.select()}
                  onBlur={goToTyped}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur()
                  }}
                  className="h-7 w-10 rounded-control border border-field bg-canvas text-center text-text outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
                />
                <span>{t('write.of', total)}</span>
              </label>
              {separator}
            </>
          )}
          <Tooltip content={t('write.zoomOut')}>
            <IconButton
              label={t('write.zoomOut')}
              onClick={() => zoomBy(-1)}
              disabled={percent <= 50}
            >
              <ZoomOut />
            </IconButton>
          </Tooltip>
          <Tooltip content={zoomHint}>
            <button
              type="button"
              onClick={toggleZoom}
              aria-label={`${zoomHint} (${t('percent', percent)})`}
              className="h-8 w-14 rounded-control text-center hover:bg-subtle hover:text-text"
            >
              {t('percent', percent)}
            </button>
          </Tooltip>
          <Tooltip content={t('write.zoomIn')}>
            <IconButton
              label={t('write.zoomIn')}
              onClick={() => zoomBy(1)}
              disabled={percent >= 400}
            >
              <ZoomIn />
            </IconButton>
          </Tooltip>
          {separator}
          <Tooltip content={`${t('reader.find')} (Ctrl+F)`}>
            <IconButton
              label={t('reader.find')}
              active={finding}
              onClick={finding ? closeFind : openFind}
            >
              <Search />
            </IconButton>
          </Tooltip>
          <Tooltip content={`${t('reader.print')} (Ctrl+P)`}>
            <IconButton
              label={t('reader.print')}
              onClick={print}
              disabled={printing !== null || !!sheet}
            >
              {printing !== null ? <Spinner /> : <Printer />}
            </IconButton>
          </Tooltip>
          <span className="pl-1.5">
            <MenuButton
              label={t('reader.tools')}
              items={tools.map((goal) => ({
                label: t(`goal.${goal}`),
                onSelect: () => onTool(goal),
              }))}
            />
          </span>
        </div>
      )}
    </>
  )

  const status = !query.trim()
    ? ''
    : !found
      ? reading
        ? t('write.find.busy', { n: reading, total })
        : t('write.find.wait')
      : found.textless
        ? t('reader.find.textless')
        : !hits.length
          ? t('write.find.none')
          : t('reader.find.at', {
              n: (current ?? 0) + 1,
              total: hits.length >= MANY ? `${MANY}+` : hits.length,
            })

  const findBar = finding && (
    <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line bg-sidebar px-3">
      <TextField
        data-reader-find
        type="search"
        icon={<Search />}
        label={t('reader.find')}
        placeholder={t('reader.find')}
        value={query}
        onValueChange={setQuery}
        className="w-72"
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            step(event.shiftKey ? -1 : 1)
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            closeFind()
          }
        }}
      />
      <Tooltip content={t('reader.find.previous')}>
        <IconButton
          label={t('reader.find.previous')}
          onClick={() => step(-1)}
          disabled={hits.length < 2}
        >
          <ChevronUp />
        </IconButton>
      </Tooltip>
      <Tooltip content={t('reader.find.next')}>
        <IconButton
          label={t('reader.find.next')}
          onClick={() => step(1)}
          disabled={hits.length < 2}
        >
          <ChevronDown />
        </IconButton>
      </Tooltip>
      <p role="status" className="m-0 min-w-0 truncate pl-1 text-[13px] text-text-soft">
        {status}
      </p>
      <Tooltip content={t('reader.find.close')}>
        <IconButton label={t('reader.find.close')} onClick={closeFind} className="ml-auto">
          <X />
        </IconButton>
      </Tooltip>
    </div>
  )

  return (
    <ReaderLayout bar={bar} find={findBar}>
      {reader.failed ? (
        <p className="m-0 flex h-full items-center justify-center px-8 text-center text-[14px] text-pretty text-text-soft">
          {t('reader.failed')}
        </p>
      ) : !sizes ? (
        <div className="flex h-full items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <PdfReader
          sizes={sizes}
          drawn={reader.drawn}
          texts={reader.texts}
          zoom={zoom}
          query={found ? query.trim() : ''}
          hits={hits}
          current={current}
          jump={jump}
          pageLabel={pageLabel}
          onNeed={reader.need}
          onRelease={reader.release}
          onPage={setPage}
          onScale={setPercent}
          onZoom={zoomBy}
        />
      )}
      {(printing !== null || printFailed) && (
        <p
          role="status"
          className="absolute right-4 bottom-4 m-0 rounded-control border border-line bg-canvas px-3 py-2 text-[13px] text-text-soft shadow-float"
        >
          {printFailed
            ? t('reader.print.failed')
            : t('reader.print.busy', { n: Math.min((printing ?? 0) + 1, total), total })}
        </p>
      )}
      {sheet && <PrintSheet pages={sheet} />}
    </ReaderLayout>
  )
}
