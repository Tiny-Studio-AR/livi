import { useCallback, useEffect, useRef, useState } from 'react'
import type { JobError } from '@/lib/jobs'
import { closeTable, openTable, tableRows, type TableInfo } from '@/lib/table'

/** Filas por pedido. */
const CHUNK = 200
/** Pedazos que se guardan: lo de alrededor de lo que se ve. */
const KEEP = 30

/** Una tabla abierta para leer: sus filas llegan a medida que se ven. */
export const useTable = (path: string) => {
  const [info, setInfo] = useState<TableInfo | null>(null)
  const [error, setError] = useState<JobError | null>(null)
  const [chunks, setChunks] = useState<Record<number, string[][]>>({})
  const held = useRef(chunks)
  held.current = chunks
  const asked = useRef(new Set<number>())
  const live = useRef(true)

  const load = useCallback(
    (chunk: number) => {
      if (held.current[chunk] || asked.current.has(chunk)) return
      asked.current.add(chunk)
      tableRows(path, chunk * CHUNK, CHUNK)
        .then((rows) => {
          if (!live.current) return
          setChunks((all) => {
            const near = Object.keys(all)
              .map(Number)
              // El primero lleva el encabezado: queda siempre.
              .filter((key) => key !== 0)
              .sort((a, b) => Math.abs(a - chunk) - Math.abs(b - chunk))
              .slice(0, KEEP)
            const next: Record<number, string[][]> = { [chunk]: rows }
            for (const key of all[0] ? [0, ...near] : near) next[key] = all[key]
            return next
          })
        })
        .catch(() => undefined)
        .finally(() => asked.current.delete(chunk))
    },
    [path],
  )

  useEffect(() => {
    live.current = true
    let current = true
    const pending = asked.current
    openTable(path)
      .then((opened) => {
        if (!current) return
        setInfo(opened)
        load(0)
      })
      .catch((reason: JobError) => current && setError(reason))
    return () => {
      current = false
      live.current = false
      pending.clear()
      closeTable(path).catch(() => undefined)
    }
  }, [path, load])

  /** Trae las filas de ese tramo que falten. */
  const need = useCallback(
    (from: number, to: number) => {
      for (let at = Math.floor(from / CHUNK); at <= Math.floor(to / CHUNK); at++) load(at)
    },
    [load],
  )

  const rowAt = useCallback(
    (row: number) => chunks[Math.floor(row / CHUNK)]?.[row % CHUNK],
    [chunks],
  )

  return { info, error, need, rowAt }
}
