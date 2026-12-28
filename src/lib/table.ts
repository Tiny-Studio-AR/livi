import { invoke } from '@tauri-apps/api/core'

export type TableInfo = {
  rows: number
  /** Letras de la celda más larga de cada columna, sobre una muestra. */
  widths: number[]
  numeric: boolean[]
  /** La fila que nombra las columnas, si hay una. */
  header: number | null
  separator: string
}

/** Una celda, por su fila y su columna en el archivo, desde 0. */
export type Cell = { row: number; column: number }

export type Area = { top: number; left: number; bottom: number; right: number }

export type FoundCells = { cells: [row: number, column: number][]; total: number }

/** Lee el archivo de nuevo. Si falla, rechaza con un código de JobError. */
export const openTable = (path: string) => invoke<TableInfo>('open_table', { path })

export const tableRows = (path: string, from: number, count: number) =>
  invoke<string[][]>('table_rows', { path, from, count })

export const findInTable = (path: string, query: string, limit: number) =>
  invoke<FoundCells>('find_in_table', { path, query, limit })

/** El pedazo elegido como texto, listo para pegar en Excel. */
export const copyTable = (path: string, area: Area) => invoke<string>('copy_table', { path, area })

export const closeTable = (path: string) => invoke<void>('close_table', { path })

/** El nombre de una columna como en Excel: A, B… Z, AA, AB. */
export const columnName = (index: number): string => {
  const letter = String.fromCharCode(65 + (index % 26))
  return index < 26 ? letter : columnName(Math.floor(index / 26) - 1) + letter
}

/** El rectángulo entre dos celdas, sin importar cuál se eligió primero. */
export const areaOf = (from: Cell, to: Cell): Area => ({
  top: Math.min(from.row, to.row),
  left: Math.min(from.column, to.column),
  bottom: Math.max(from.row, to.row),
  right: Math.max(from.column, to.column),
})

export const inArea = (area: Area, row: number, column: number) =>
  row >= area.top && row <= area.bottom && column >= area.left && column <= area.right

/** Dónde empieza cada columna, en píxeles; al final, el ancho de todas juntas. */
export const offsetsOf = (widths: number[]) => {
  const offsets = [0]
  for (const width of widths) offsets.push(offsets[offsets.length - 1] + width)
  return offsets
}

/** Las columnas que se ven entre dos puntos: la primera y la última. */
export const columnsBetween = (offsets: number[], from: number, to: number) => {
  const last = offsets.length - 2
  let first = 0
  while (first < last && offsets[first + 1] <= from) first++
  let end = first
  while (end < last && offsets[end + 1] < to) end++
  return { first, last: end }
}

type Limits = { firstRow: number; lastRow: number; lastColumn: number; page: number }

/** A qué celda lleva una tecla desde `at`. `null`: esa tecla no mueve. */
export const stepCell = (key: string, ctrl: boolean, at: Cell, limits: Limits): Cell | null => {
  const { firstRow, lastRow, lastColumn, page } = limits
  const to = (row: number, column: number): Cell => ({
    row: Math.max(firstRow, Math.min(lastRow, row)),
    column: Math.max(0, Math.min(lastColumn, column)),
  })
  switch (key) {
    case 'ArrowUp':
      return to(ctrl ? firstRow : at.row - 1, at.column)
    case 'ArrowDown':
      return to(ctrl ? lastRow : at.row + 1, at.column)
    case 'ArrowLeft':
      return to(at.row, ctrl ? 0 : at.column - 1)
    case 'ArrowRight':
      return to(at.row, ctrl ? lastColumn : at.column + 1)
    case 'PageUp':
      return to(at.row - page, at.column)
    case 'PageDown':
      return to(at.row + page, at.column)
    case 'Home':
      return to(ctrl ? firstRow : at.row, 0)
    case 'End':
      return to(ctrl ? lastRow : at.row, lastColumn)
    default:
      return null
  }
}
