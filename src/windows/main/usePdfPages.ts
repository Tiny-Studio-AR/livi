import { useCallback, useEffect, useRef, useState } from 'react'
import type { JobError } from '@/lib/jobs'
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

type Loader = {
  path: string
  wanted: Set<number>
  asked: Set<number>
  urls: string[]
  busy: boolean
}

/** Páginas de un PDF con sus miniaturas y lo que se va cambiando antes de guardar. */
export const usePdfPages = (path: string | null) => {
  const [sizes, setSizes] = useState<PageSize[]>([])
  const [thumbs, setThumbs] = useState<Record<number, string>>({})
  const [items, setItems] = useState<PageItem[]>([])
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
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

  const turn = useCallback((id: string) => {
    setResult(null)
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, rotate: (item.rotate + 90) % 360 } : item,
      ),
    )
  }, [])

  const toggle = useCallback((id: string) => {
    setResult(null)
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, removed: !item.removed } : item)),
    )
  }, [])

  /** Gira un cuarto de vuelta todas las páginas que quedan. */
  const turnAll = useCallback(() => {
    setResult(null)
    setItems((current) =>
      current.map((item) => (item.removed ? item : { ...item, rotate: (item.rotate + 90) % 360 })),
    )
  }, [])

  const reset = useCallback(() => {
    setResult(null)
    setItems((current) =>
      [...current]
        .sort((a, b) => a.index - b.index)
        .map((item) => ({ ...item, rotate: 0, removed: false })),
    )
  }, [])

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
      outcome = await editPdf(path, kept, sizes.length)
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

  const move: typeof setItems = (next) => {
    setResult(null)
    setItems(next)
  }

  return {
    sizes,
    thumbs,
    need,
    loadLarge,
    items,
    move,
    failed,
    kept,
    changed,
    saving,
    result,
    turn,
    turnAll,
    toggle,
    reset,
    save,
  }
}
