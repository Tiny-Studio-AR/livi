import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { cn } from '@/lib/cn'
import {
  columnName,
  columnsBetween,
  inArea,
  offsetsOf,
  stepCell,
  type Area,
  type Cell,
  type TableInfo,
} from '@/lib/table'

/** Alto de una fila, en píxeles. */
const ROW = 30
/** Lo más alto que dibuja WebView2, en píxeles de la pantalla. */
const TALLEST = 33_000_000

/** Cuántas filas se pueden recorrer: con la pantalla agrandada entran menos. */
export const mostRows = () => Math.floor(TALLEST / (ROW * (window.devicePixelRatio || 1))) - 2
/** Filas dibujadas de más arriba y abajo, para que mover no muestre huecos. */
const AHEAD = 12

/** Lo elegido: desde qué celda y hasta cuál. */
export type Selection = { from: Cell; to: Cell }

type TableGridProps = {
  info: TableInfo
  /** La primera fila que se mueve: el encabezado, si está arriba de todo, queda fijo. */
  first: number
  /** Cuántas filas se muestran desde `first`. */
  count: number
  /** Una fila del archivo, si ya llegó. */
  rowAt: (row: number) => string[] | undefined
  label: string
  selection: Selection | null
  area: Area | null
  /** Las celdas encontradas, como "fila:columna". */
  found: Set<string>
  /** Traer una celda a la vista: `key` cambia en cada pedido. */
  jump: { cell: Cell; key: number } | null
  onNeed: (from: number, to: number) => void
  onSelect: (selection: Selection) => void
  onSelectAll: () => void
  onCopy: () => void
}

/** Una planilla para leer: solo dibuja lo que se ve, así un archivo de un millón de filas
 * se mueve igual que uno de diez. */
export const TableGrid = ({
  info,
  first,
  count,
  rowAt,
  label,
  selection,
  area,
  found,
  jump,
  onNeed,
  onSelect,
  onSelectAll,
  onCopy,
}: TableGridProps) => {
  const scroller = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, left: 0, width: 0, height: 0 })
  const columns = info.widths.length
  const last = first + count - 1

  const gutter = 24 + String(first + count).length * 8
  const widths = useMemo(
    () => info.widths.map((letters) => Math.max(64, Math.min(340, letters * 7.2 + 24))),
    [info.widths],
  )
  const offsets = useMemo(() => offsetsOf(widths), [widths])
  const across = gutter + offsets[columns]

  const measure = useCallback(() => {
    const box = scroller.current
    if (!box) return
    const { scrollTop: top, scrollLeft: left, clientWidth: width, clientHeight: height } = box
    setView((now) =>
      now.top === top && now.left === left && now.width === width && now.height === height
        ? now
        : { top, left, width, height },
    )
  }, [])

  useLayoutEffect(() => {
    const box = scroller.current
    if (!box) return
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    measure()
    return () => observer.disconnect()
  }, [measure])

  const visible = Math.max(1, Math.floor((view.height - ROW) / ROW))
  const start = Math.max(0, Math.floor(view.top / ROW) - AHEAD)
  const end = Math.min(count - 1, Math.floor(view.top / ROW) + visible + 1 + AHEAD)
  const shown = columnsBetween(offsets, view.left, view.left + Math.max(0, view.width - gutter))

  useEffect(() => {
    if (end >= start) onNeed(first + start, first + end)
  }, [first, start, end, onNeed])

  const reveal = useCallback(
    (cell: Cell, centered = false) => {
      const box = scroller.current
      if (!box) return
      if (cell.row >= first) {
        const y = (cell.row - first) * ROW
        const room = box.clientHeight - ROW
        if (y < box.scrollTop || y + ROW > box.scrollTop + room) {
          box.scrollTop = centered ? y - room / 2 : y < box.scrollTop ? y : y + ROW - room
        }
      }
      const x = offsets[cell.column]
      const right = offsets[cell.column + 1]
      const room = box.clientWidth - gutter
      if (x < box.scrollLeft || right - x > room) box.scrollLeft = x
      else if (right > box.scrollLeft + room) box.scrollLeft = right - room
    },
    [first, offsets, gutter],
  )

  useEffect(() => {
    if (jump) reveal(jump.cell, true)
  }, [jump, reveal])

  const cellFrom = (target: EventTarget): Cell | null => {
    const at = target instanceof Element && target.closest<HTMLElement>('[data-at]')
    if (!at) return null
    const [row, column] = (at.dataset.at ?? '').split(':').map(Number)
    return { row, column }
  }

  // Arrastrar extiende lo elegido, como en cualquier planilla.
  const dragging = useRef(false)
  const press = (event: PointerEvent) => {
    if (event.button !== 0) return
    const target = event.target as Element
    const name = target.closest<HTMLElement>('[data-column]')
    const mark = target.closest<HTMLElement>('[data-row]')
    if (name) {
      const column = Number(name.dataset.column)
      const from = event.shiftKey && selection ? selection.from.column : column
      // La columna entera lleva su nombre.
      return onSelect({
        from: { row: info.header === 0 ? 0 : first, column: from },
        to: { row: last, column },
      })
    }
    if (mark) {
      const row = Number(mark.dataset.row)
      const from = event.shiftKey && selection ? selection.from.row : row
      return onSelect({ from: { row: from, column: 0 }, to: { row, column: columns - 1 } })
    }
    const cell = cellFrom(target)
    if (!cell) return
    dragging.current = true
    onSelect({ from: event.shiftKey && selection ? selection.from : cell, to: cell })
  }
  const drag = (event: PointerEvent) => {
    if (!dragging.current || !selection) return
    if (!(event.buttons & 1)) {
      dragging.current = false
      return
    }
    const cell = cellFrom(event.target)
    if (!cell || (cell.row === selection.to.row && cell.column === selection.to.column)) return
    onSelect({ from: selection.from, to: cell })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey) return
    const key = event.key.toLowerCase()
    if (event.ctrlKey && key === 'a') {
      event.preventDefault()
      return onSelectAll()
    }
    if (event.ctrlKey && key === 'c') {
      event.preventDefault()
      return onCopy()
    }
    const limits = { firstRow: first, lastRow: last, lastColumn: columns - 1, page: visible }
    const origin = { row: first + Math.floor(view.top / ROW), column: 0 }
    const next = stepCell(event.key, event.ctrlKey, selection?.to ?? origin, limits)
    if (!next || count === 0) return
    event.preventDefault()
    // La primera flecha solo elige dónde se está; las demás teclas ya van a su lugar.
    const settles = !selection && !event.ctrlKey && event.key.startsWith('Arrow')
    const to = settles ? origin : next
    onSelect({ from: event.shiftKey && selection ? selection.from : to, to })
    reveal(to)
  }

  const idOf = (cell: Cell) => `cell-${cell.row}-${cell.column}`
  const range = (from: number, to: number) =>
    Array.from({ length: Math.max(0, to - from + 1) }, (_, at) => from + at)
  const seen = range(shown.first, shown.last)
  const names = info.header === 0 ? rowAt(0) : undefined
  const headed = info.header === 0

  return (
    <div
      ref={scroller}
      data-table
      role="grid"
      tabIndex={0}
      aria-label={label}
      aria-rowcount={info.rows}
      aria-colcount={columns}
      aria-multiselectable
      aria-activedescendant={selection ? idOf(selection.to) : undefined}
      onScroll={measure}
      onPointerDown={press}
      onPointerMove={drag}
      onPointerUp={() => (dragging.current = false)}
      onKeyDown={onKeyDown}
      className="group relative h-full cursor-default overflow-auto text-[13px] focus-visible:outline-none"
    >
      <div className="relative" style={{ width: across, height: (count + 1) * ROW }}>
        <div
          role="row"
          aria-rowindex={headed ? 1 : undefined}
          className="sticky top-0 z-20 border-b border-line-strong bg-sidebar font-medium text-text"
          style={{ width: across, height: ROW }}
        >
          <span
            className="sticky left-0 z-10 block h-full border-r border-line-strong bg-sidebar"
            style={{ width: gutter }}
          />
          {seen.map((column) => {
            const on = area !== null && column >= area.left && column <= area.right
            return (
              <span
                key={column}
                id={headed ? idOf({ row: 0, column }) : undefined}
                role="columnheader"
                aria-colindex={column + 1}
                data-column={column}
                title={names?.[column]}
                className={cn(
                  'absolute top-0 flex h-full items-center border-r border-line px-2.5',
                  info.numeric[column] && 'justify-end',
                  on && 'bg-subtle',
                )}
                style={{ left: gutter + offsets[column], width: widths[column] }}
              >
                <span className="truncate">{headed ? names?.[column] : columnName(column)}</span>
              </span>
            )
          })}
        </div>
        {range(start, end).map((at) => {
          const row = first + at
          const cells = rowAt(row)
          const marked = area !== null && row >= area.top && row <= area.bottom
          return (
            <div
              key={row}
              role="row"
              aria-rowindex={row + 1}
              className={cn(
                'absolute left-0 border-b border-line',
                info.header === row && 'font-medium',
              )}
              style={{ top: (at + 1) * ROW, width: across, height: ROW }}
            >
              <span
                role="rowheader"
                data-row={row}
                className={cn(
                  'sticky left-0 z-10 flex h-full items-center justify-end border-r border-line-strong pr-2 text-text-muted tabular-nums',
                  marked ? 'bg-subtle text-text' : 'bg-sidebar',
                )}
                style={{ width: gutter }}
              >
                {row + 1}
              </span>
              {seen.map((column) => {
                const chosen = area !== null && inArea(area, row, column)
                const active = selection?.to.row === row && selection.to.column === column
                const hit = found.has(`${row}:${column}`)
                return (
                  <span
                    key={column}
                    id={idOf({ row, column })}
                    role="gridcell"
                    aria-colindex={column + 1}
                    aria-selected={chosen}
                    data-at={`${row}:${column}`}
                    className={cn(
                      'absolute top-0 flex h-full items-center border-r border-line px-2.5 text-text',
                      info.numeric[column] && 'justify-end tabular-nums',
                      hit && active ? 'bg-brand/45' : chosen ? 'bg-brand/15' : hit && 'bg-brand/25',
                      active && 'outline-2 -outline-offset-2 group-focus:outline-focus',
                      active && (hit ? 'outline-brand-strong' : 'outline-field'),
                    )}
                    style={{ left: gutter + offsets[column], width: widths[column] }}
                  >
                    <span className="truncate">{cells?.[column]}</span>
                  </span>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
