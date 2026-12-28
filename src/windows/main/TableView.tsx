import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Search } from 'lucide-react'
import { copyText } from '@/lib/clipboard'
import { tableTargets, type TableTarget } from '@/lib/goals'
import { useT, type MessageKey } from '@/lib/i18n'
import { shortcutOf } from '@/lib/shortcuts'
import { areaOf, columnName, copyTable, findInTable, type Cell, type FoundCells } from '@/lib/table'
import { IconButton, Spinner, Tooltip } from '@/ui/atoms'
import { FindBar, focusFind, MenuButton } from '@/ui/molecules'
import { TableGrid, type Selection } from '@/ui/organisms'
import { ReaderLayout } from '@/ui/templates/ReaderLayout'
import { useTable } from './useTable'

/** El navegador no dibuja algo más alto que esto: un archivo más largo se muestra hasta acá
 * y se convierte entero. */
const SHOWN_ROWS = 1_000_000
const FIND_LIMIT = 1000
const none = new Set<string>()

const separators: Record<string, MessageKey> = {
  ',': 'table.separator.comma',
  ';': 'table.separator.semicolon',
  '\t': 'table.separator.tab',
}

type TableViewProps = {
  path: string
  name: string
  locale: string
  /** Hay una tarea en marcha: no se empieza otra. */
  busy: boolean
  onBack: () => void
  onConvert: (to: TableTarget) => void
}

const focusGrid = () =>
  document.querySelector<HTMLElement>('[data-table]')?.focus({ preventScroll: true })

/** Un CSV abierto como planilla, para leer, buscar, copiar y pasar a otro formato. */
export const TableView = ({ path, name, locale, busy, onBack, onConvert }: TableViewProps) => {
  const t = useT()
  const { info, error, need, rowAt } = useTable(path)
  const first = info?.header === 0 ? 1 : 0
  const total = info ? info.rows - first : 0
  const count = Math.min(total, SHOWN_ROWS)

  const [selection, setSelection] = useState<Selection | null>(null)
  const area = useMemo(() => (selection ? areaOf(selection.from, selection.to) : null), [selection])
  const [jump, setJump] = useState<{ cell: Cell; key: number } | null>(null)

  const ready = info !== null
  useEffect(() => {
    if (ready) focusGrid()
  }, [ready])

  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<FoundCells | null>(null)
  const [current, setCurrent] = useState(0)

  const goTo = useCallback(
    (hit: number, cells: FoundCells['cells']) => {
      setCurrent(hit)
      const [row, column] = cells[hit]
      const cell = { row, column }
      if (row < first + SHOWN_ROWS) {
        setSelection({ from: cell, to: cell })
        setJump({ cell, key: Date.now() })
      }
    },
    [first],
  )

  useEffect(() => {
    const wanted = query.trim()
    setFound(null)
    if (!wanted || !ready) return
    let live = true
    const timer = setTimeout(() => {
      findInTable(path, wanted, FIND_LIMIT)
        .catch(() => ({ cells: [], total: 0 }) as FoundCells)
        .then((result) => {
          if (!live) return
          setFound(result)
          if (result.cells.length) goTo(0, result.cells)
        })
    }, 200)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, ready, path, goTo])

  const hits = found?.cells ?? []
  const marks = useMemo(
    () => (found ? new Set(found.cells.map(([row, column]) => `${row}:${column}`)) : none),
    [found],
  )
  const openFind = () => {
    setFinding(true)
    focusFind()
  }
  const closeFind = () => {
    setFinding(false)
    setQuery('')
    focusGrid()
  }

  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 3000)
    return () => clearTimeout(timer)
  }, [notice])

  const amount = (value: number) => value.toLocaleString(locale)
  const cellsOf = (rows: number, columns: number) =>
    t('table.area', { rows: amount(rows), columns: amount(columns) })

  const copy = async () => {
    if (!area) return
    const done = await copyTable(path, area)
      .then(copyText)
      .catch(() => false)
    const single = area.top === area.bottom && area.left === area.right
    setNotice(
      !done
        ? t('table.copy.failed')
        : single
          ? t('table.copied.one')
          : t('table.copied', cellsOf(area.bottom - area.top + 1, area.right - area.left + 1)),
    )
  }
  const selectAll = () => {
    if (!info) return
    setSelection({
      from: { row: 0, column: 0 },
      to: { row: info.rows - 1, column: info.widths.length - 1 },
    })
  }

  const onKey = (event: KeyboardEvent) => {
    const target = event.target instanceof HTMLElement ? event.target : null
    const shortcut = shortcutOf(event, !!target?.closest('input, textarea'))
    if (!shortcut || document.querySelector('[role="menu"], [role="dialog"]')) return
    if (shortcut === 'find' && ready) {
      event.preventDefault()
      openFind()
    }
    // La ventana no se imprime: para eso la tabla se pasa a PDF.
    if (shortcut === 'print') event.preventDefault()
    if (shortcut === 'unselect') {
      if (finding) closeFind()
      else setSelection(null)
    }
  }
  const keyNow = useRef(onKey)
  keyNow.current = onKey
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyNow.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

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
        <div className="flex shrink-0 items-center gap-1">
          <Tooltip content={`${t('table.find')} (Ctrl+F)`}>
            <IconButton
              label={t('table.find')}
              active={finding}
              onClick={finding ? closeFind : openFind}
            >
              <Search />
            </IconButton>
          </Tooltip>
          <span className="pl-1.5">
            <MenuButton
              label={t('table.convert')}
              disabled={busy}
              items={tableTargets.map((to) => ({
                label: t(`tableTo.${to}`),
                onSelect: () => onConvert(to),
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
      ? t('write.find.wait')
      : !hits.length
        ? t('table.find.none')
        : t('reader.find.at', {
            n: amount(current + 1),
            total:
              found.total > hits.length
                ? `${amount(hits.length)} (${t('table.find.more', amount(found.total))})`
                : amount(found.total),
          })

  const single = area && area.top === area.bottom && area.left === area.right
  const picked = !area
    ? ''
    : single
      ? (rowAt(area.top)?.[area.left] ?? '')
      : cellsOf(area.bottom - area.top + 1, area.right - area.left + 1)
  const about =
    info &&
    [
      total === 1 ? t('table.rows.one') : t('table.rows', amount(total)),
      info.widths.length === 1
        ? t('table.columns.one')
        : t('table.columns', amount(info.widths.length)),
      count < total && t('table.partial', amount(count)),
      info.widths.length > 1 &&
        (info.separator in separators
          ? t(separators[info.separator])
          : t('table.separator.other', info.separator)),
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <ReaderLayout
      bar={bar}
      find={
        finding && (
          <FindBar
            label={t('table.find')}
            query={query}
            status={status}
            many={hits.length > 1}
            onQuery={setQuery}
            onStep={(by) => hits.length && goTo((current + by + hits.length) % hits.length, hits)}
            onClose={closeFind}
          />
        )
      }
      footer={
        info && (
          <>
            <p className="m-0 min-w-0 flex-1 truncate text-text select-text">
              {single && (
                <span className="pr-2 text-text-muted select-none">
                  {columnName(area.left)}
                  {area.top + 1}
                </span>
              )}
              {picked}
            </p>
            <p role="status" className="m-0 shrink-0">
              {notice ?? about}
            </p>
          </>
        )
      }
    >
      {error ? (
        <p className="m-0 flex h-full items-center justify-center px-8 text-center text-[14px] text-pretty text-text-soft">
          {error === 'empty' ? t('error.empty') : t('table.failed')}
        </p>
      ) : !info ? (
        <div className="flex h-full items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <TableGrid
          info={info}
          first={first}
          count={count}
          rowAt={rowAt}
          label={name}
          selection={selection}
          area={area}
          found={marks}
          jump={jump}
          onNeed={need}
          onSelect={setSelection}
          onSelectAll={selectAll}
          onCopy={copy}
        />
      )}
    </ReaderLayout>
  )
}
