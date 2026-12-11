import { useCallback, useEffect, useRef, useState } from 'react'
import type { JobError } from '@/lib/jobs'
import {
  editPdf,
  pdfPages,
  pdfThumbnail,
  type EditedPdf,
  type PageEdit,
  type PageItem,
  type PageSize,
} from '@/lib/preview'

const THUMB_WIDTH = 240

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

  useEffect(() => {
    if (!path) return
    let cancelled = false
    const urls: string[] = []
    setSizes([])
    setThumbs({})
    setItems([])
    setFailed(false)
    setResult(null)

    pdfPages(path)
      .then(async (found) => {
        if (cancelled) return
        setSizes(found)
        setItems(found.map((_, index) => ({ id: `p${index}`, index, rotate: 0, removed: false })))
        // De a una, en orden: las primeras aparecen enseguida.
        for (let index = 0; index < found.length && !cancelled; index += 1) {
          const url = await pdfThumbnail(path, index, THUMB_WIDTH).catch(() => null)
          if (!url) continue
          if (cancelled) {
            URL.revokeObjectURL(url)
            break
          }
          urls.push(url)
          setThumbs((current) => ({ ...current, [index]: url }))
        }
      })
      .catch(() => !cancelled && setFailed(true))

    return () => {
      cancelled = true
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [path])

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

  const reset = useCallback(() => {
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

  const move: typeof setItems = (next) => {
    setResult(null)
    setItems(next)
  }

  return {
    sizes,
    thumbs,
    items,
    move,
    failed,
    kept,
    changed,
    saving,
    result,
    turn,
    toggle,
    reset,
    save,
  }
}
