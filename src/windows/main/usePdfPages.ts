import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react'
import type { Dest, JobError } from '@/lib/jobs'
import {
  editPdf,
  pdfPages,
  pdfThumbnail,
  pdfThumbnails,
  type EditedPdf,
  type PageEdit,
  type PageItem,
  type PageSize,
} from '@/lib/preview'

/** Nítidas también con la pantalla al 150 o 200 %. */
const thumbWidth = () => Math.min(600, Math.round(240 * (window.devicePixelRatio || 1)))
/** Cuántas miniaturas se piden juntas: el PDF se abre una vez por tanda. */
const BATCH = 8
/** Ancho de la página en grande: se lee bien a ventana completa. */
const LARGE_WIDTH = 1600
/** Cuántos cambios se pueden deshacer. */
const HISTORY = 50

type Loader = {
  path: string
  wanted: Set<number>
  asked: Set<number>
  urls: string[]
  busy: boolean
}

/** Páginas de un PDF con sus miniaturas y lo que se va cambiando antes de guardar. */
export const usePdfPages = (path: string | null, suffix: string, dest: Dest) => {
  const [sizes, setSizes] = useState<PageSize[]>([])
  const [thumbs, setThumbs] = useState<Record<number, string>>({})
  const [items, setItems] = useState<PageItem[]>([])
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  // Las páginas elegidas para girar o sacar juntas, y la última, para elegir un tramo.
  const [selected, setSelected] = useState<string[]>([])
  const lastPicked = useRef<string | null>(null)
  // Cómo estaban las páginas antes de cada cambio, para deshacer de a uno.
  const [history, setHistory] = useState<PageItem[][]>([])
  // Lo deshecho, para poder rehacerlo mientras no se cambie otra cosa.
  const [undone, setUndone] = useState<PageItem[][]>([])
  const [result, setResult] = useState<EditedPdf | { error: JobError } | null>(null)
  // El PDF que está a la vista: un guardado que termina tarde no pisa a otro.
  const current = useRef(path)
  current.current = path
  // Las miniaturas del PDF a la vista: cuáles faltan, cuáles ya se pidieron.
  const loader = useRef<Loader | null>(null)

  useEffect(() => {
    setSizes([])
    setThumbs({})
    setItems([])
    setFailed(false)
    setResult(null)
    setSelected([])
    setHistory([])
    setUndone([])
    lastPicked.current = null
    if (!path) return
    const session: Loader = { path, wanted: new Set(), asked: new Set(), urls: [], busy: false }
    loader.current = session
    let cancelled = false

    pdfPages(path)
      .then((found) => {
        if (cancelled) return
        setSizes(found)
        setItems(found.map((_, index) => ({ id: `p${index}`, index, rotate: 0, removed: false })))
      })
      .catch(() => !cancelled && setFailed(true))

    return () => {
      cancelled = true
      loader.current = null
      session.urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [path])

  /** Pide la miniatura de una página que entró a la vista. Se juntan de a tandas. */
  const need = useCallback((index: number) => {
    const session = loader.current
    if (!session || session.asked.has(index)) return
    session.wanted.add(index)
    if (session.busy) return
    session.busy = true
    void (async () => {
      while (session.wanted.size && loader.current === session) {
        const batch = [...session.wanted].sort((a, b) => a - b).slice(0, BATCH)
        batch.forEach((page) => {
          session.wanted.delete(page)
          session.asked.add(page)
        })
        const urls = await pdfThumbnails(session.path, batch, thumbWidth()).catch(
          (): Record<number, string> => ({}),
        )
        if (loader.current !== session) {
          Object.values(urls).forEach((url) => URL.revokeObjectURL(url))
          break
        }
        session.urls.push(...Object.values(urls))
        setThumbs((loaded) => ({ ...loaded, ...urls }))
      }
      session.busy = false
    })()
  }, [])

  /** Todo cambio en las páginas pasa por acá: deja de valer lo guardado y se puede deshacer. */
  const change = (next: SetStateAction<PageItem[]>) => {
    setResult(null)
    setHistory((past) => [...past, items].slice(-HISTORY))
    setUndone([])
    setItems(next)
  }

  const undo = () => {
    const before = history[history.length - 1]
    if (!before) return
    setResult(null)
    setHistory((past) => past.slice(0, -1))
    setUndone((later) => [...later, items])
    setItems(before)
  }

  const redo = () => {
    const after = undone[undone.length - 1]
    if (!after) return
    setResult(null)
    setUndone((later) => later.slice(0, -1))
    setHistory((past) => [...past, items].slice(-HISTORY))
    setItems(after)
  }

  const turn = (id: string) =>
    change((current) =>
      current.map((item) =>
        item.id === id ? { ...item, rotate: (item.rotate + 90) % 360 } : item,
      ),
    )

  const toggle = (id: string) =>
    change((current) =>
      current.map((item) => (item.id === id ? { ...item, removed: !item.removed } : item)),
    )

  /** Gira un cuarto de vuelta todas las páginas que quedan. */
  const turnAll = () =>
    change((current) =>
      current.map((item) => (item.removed ? item : { ...item, rotate: (item.rotate + 90) % 360 })),
    )

  const selectAll = () => setSelected(items.filter((item) => !item.removed).map((item) => item.id))

  /** Elige o deja de elegir una página. Con `range`, todas desde la última elegida. */
  const select = (id: string, range: boolean) => {
    const from = items.findIndex((item) => item.id === lastPicked.current)
    const to = items.findIndex((item) => item.id === id)
    lastPicked.current = id
    if (range && from >= 0 && to >= 0) {
      const span = items.slice(Math.min(from, to), Math.max(from, to) + 1).map((item) => item.id)
      setSelected((current) => [...new Set([...current, ...span])])
      return
    }
    setSelected((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
    )
  }

  const unselect = useCallback(() => {
    setSelected([])
    lastPicked.current = null
  }, [])

  const turnSelected = () => {
    change((current) =>
      current.map((item) =>
        selected.includes(item.id) && !item.removed
          ? { ...item, rotate: (item.rotate + 90) % 360 }
          : item,
      ),
    )
  }

  /** Saca las elegidas o, con `keep`, todas las demás. */
  const removeSelected = (keep = false) => {
    change((current) =>
      current.map((item) => ({
        ...item,
        removed: keep ? !selected.includes(item.id) : selected.includes(item.id) || item.removed,
      })),
    )
    unselect()
  }

  const reset = () => {
    setSelected([])
    change((current) =>
      [...current]
        .sort((a, b) => a.index - b.index)
        .map((item) => ({ ...item, rotate: 0, removed: false })),
    )
  }

  const kept: PageEdit[] = items
    .filter((item) => !item.removed)
    .map(({ index, rotate }) => ({ index, rotate }))
  const changed = items.some(
    (item, position) => item.removed || item.rotate !== 0 || item.index !== position,
  )

  const save = async () => {
    if (!path || !kept.length) return
    setSaving(true)
    let outcome: EditedPdf | { error: JobError }
    try {
      outcome = await editPdf(path, kept, sizes.length, suffix, dest)
    } catch (error) {
      outcome = { error: error as JobError }
    }
    setSaving(false)
    if (current.current === path) setResult(outcome)
  }

  const loadLarge = useCallback(
    (index: number) =>
      path ? pdfThumbnail(path, index, LARGE_WIDTH) : Promise.reject(new Error('sin PDF')),
    [path],
  )

  return {
    sizes,
    thumbs,
    need,
    loadLarge,
    items,
    move: change,
    failed,
    kept,
    changed,
    saving,
    result,
    selected,
    select,
    selectAll,
    unselect,
    undo,
    canUndo: history.length > 0,
    redo,
    canRedo: undone.length > 0,
    turnSelected,
    removeSelected,
    turn,
    turnAll,
    toggle,
    reset,
    save,
  }
}
