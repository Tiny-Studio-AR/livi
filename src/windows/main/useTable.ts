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
  const asked = useRef(new Map<number, Promise<void>>())
  /** El pedazo del medio de lo que se ve: los que están lejos se sueltan. */
  const middle = useRef(0)
  const live = useRef(true)

  const load = useCallback(
    (chunk: number) => {
      if (held.current[chunk] || asked.current.has(chunk)) return
      const answer = tableRows(path, chunk * CHUNK, CHUNK)
        .then((rows) => {
          if (!live.current) return
          setChunks((all) => {
            const next: Record<number, string[][]> = { ...all, [chunk]: rows }
            const far = Object.keys(next)
              .map(Number)
              // El primero lleva el encabezado: queda siempre.
              .filter((key) => key !== 0)
              .sort((a, b) => Math.abs(a - middle.current) - Math.abs(b - middle.current))
              .slice(KEEP)
            for (const key of far) delete next[key]
            return next
          })
        })
        .catch((reason: JobError) => {
          if (live.current) setError(reason)
        })
        .finally(() => asked.current.delete(chunk))
      asked.current.set(chunk, answer)
    },
    [path],
  )

  useEffect(() => {
    live.current = true
    let current = true
    const pending = asked.current
    const opening = openTable(path)
      .then((opened) => {
        if (!current) return
        setInfo(opened)
        load(0)
      })
      .catch((reason: JobError) => {
        if (current) setError(reason)
      })
    return () => {
      current = false
      live.current = false
      // Se cierra cuando el motor terminó con lo pedido: antes, volvería a quedar en memoria.
      Promise.allSettled([opening, ...pending.values()])
        .then(() => closeTable(path))
        .catch(() => undefined)
      pending.clear()
    }
  }, [path, load])

  /** Trae las filas de ese tramo que falten. */
  const need = useCallback(
    (from: number, to: number) => {
      const first = Math.floor(from / CHUNK)
      const last = Math.floor(to / CHUNK)
      middle.current = (first + last) / 2
      for (let at = first; at <= last; at++) load(at)
    },
    [load],
  )

  const rowAt = useCallback(
    (row: number) => chunks[Math.floor(row / CHUNK)]?.[row % CHUNK],
    [chunks],
  )

  return { info, error, need, rowAt }
}
