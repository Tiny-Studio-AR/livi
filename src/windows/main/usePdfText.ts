import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dest, JobError } from '@/lib/jobs'
import {
  pdfPages,
  pdfText,
  pdfThumbnail,
  writePdfText,
  type EditedPdf,
  type Family,
  type PageSize,
  type PageText,
  type Rgb,
  type Span,
  type TextEdit,
} from '@/lib/preview'
import { findSpans, type Hit } from '@/lib/search'

/** Ancho de la página dibujada: nítida a ventana completa y con la pantalla al 150 %. */
const pageWidth = () => Math.min(2400, Math.round(1100 * (window.devicePixelRatio || 1)))
/** Cuántos cambios se pueden deshacer. */
const HISTORY = 100
/** Cuerpo del texto nuevo, en puntos: el de un formulario impreso. */
export const DEFAULT_SIZE = 12
export const sizeRange = { min: 4, max: 96 } as const

/** Un texto en la página: uno nuevo, o uno que ocupa el lugar de un tramo del PDF. */
export type TextBox = TextEdit & {
  id: string
  /** El tramo que reemplaza, como estaba, para saber si se cambió algo. */
  original: Span | null
}

export type BoxStyle = Pick<TextBox, 'size' | 'family' | 'bold' | 'color'>

const same = (a: Rgb, b: Rgb) => a.every((part, index) => Math.abs(part - b[index]) < 0.01)

/** Si el texto cambia algo del PDF: uno nuevo con letras, o un tramo tocado. */
const counts = (box: TextBox) => {
  if (!box.original) return box.text.trim() !== ''
  const { original } = box
  return (
    box.text !== original.text ||
    box.size !== original.size ||
    box.family !== original.family ||
    box.bold !== original.bold ||
    !same(box.color, original.color) ||
    box.x !== original.x ||
    box.y !== original.y
  )
}

let nextId = 0
const newId = () => `t${++nextId}`

/** Texto de un PDF que se cambia o se agrega, página por página, hasta guardarlo. */
export const usePdfText = (path: string | null, suffix: string, dest: Dest) => {
  const [sizes, setSizes] = useState<PageSize[]>([])
  const total = sizes.length
  const [page, setPage] = useState(0)
  const [texts, setTexts] = useState<Record<number, PageText | 'failed'>>({})
  const [image, setImage] = useState<{ page: number; url: string } | null>(null)
  const [failed, setFailed] = useState(false)
  const [boxes, setBoxes] = useState<TextBox[]>([])
  const [history, setHistory] = useState<TextBox[][]>([])
  const [undone, setUndone] = useState<TextBox[][]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<EditedPdf | { error: JobError } | null>(null)
  // Con las letras de un mismo texto se deshace todo junto, no de a una.
  const lastChange = useRef<string | null>(null)
  const current = useRef(path)
  current.current = path

  useEffect(() => {
    setSizes([])
    setPage(0)
    setTexts({})
    setFailed(false)
    setBoxes([])
    setHistory([])
    setUndone([])
    setSelected(null)
    setResult(null)
    lastChange.current = null
    if (!path) return
    let cancelled = false
    pdfPages(path)
      .then((found) => !cancelled && setSizes(found))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [path])

  // El texto de la página a la vista se pide una vez.
  useEffect(() => {
    if (!path || !total || texts[page]) return
    let cancelled = false
    pdfText(path, page)
      .then((found) => !cancelled && setTexts((all) => ({ ...all, [page]: found })))
      .catch(() => !cancelled && setTexts((all) => ({ ...all, [page]: 'failed' })))
    return () => {
      cancelled = true
    }
  }, [path, total, page, texts])

  useEffect(() => {
    if (!path || !total) return
    let cancelled = false
    let url: string | null = null
    pdfThumbnail(path, page, pageWidth())
      .then((loaded) => {
        url = loaded
        if (cancelled) URL.revokeObjectURL(loaded)
        else setImage({ page, url: loaded })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
      setImage(null)
    }
  }, [path, total, page])

  /** Todo cambio pasa por acá. Con `key`, los cambios seguidos de lo mismo se deshacen juntos. */
  const change = (next: (current: TextBox[]) => TextBox[], key: string | null = null) => {
    setResult(null)
    setUndone([])
    if (key === null || key !== lastChange.current) {
      setHistory((past) => [...past, boxes].slice(-HISTORY))
    }
    lastChange.current = key
    setBoxes(next)
  }

  /** Un texto que empieza igual a como estaba no es un cambio todavía: entra al historial
   * recién con lo primero que se le haga, así Deshacer nunca da un paso que no se ve. */
  const open = (box: TextBox) => {
    lastChange.current = null
    setResult(null)
    setUndone([])
    setBoxes((all) => [...all, box])
  }

  /** Deshacer o rehacer en otra página lleva a esa página, con el texto que cambió elegido:
   * si no, el único rastro sería la cuenta de cambios. */
  const show = (from: TextBox[], to: TextBox[]) => {
    const key = (box: TextBox) => JSON.stringify(box)
    const before = new Map(from.map((box) => [box.id, key(box)]))
    const after = new Map(to.map((box) => [box.id, key(box)]))
    const moved =
      to.find((box) => before.get(box.id) !== key(box)) ??
      from.find((box) => after.get(box.id) !== key(box))
    if (!moved) return
    if (moved.page !== page) setPage(moved.page)
    setSelected(after.has(moved.id) ? moved.id : null)
  }

  const undo = () => {
    const before = history[history.length - 1]
    if (!before) return
    lastChange.current = null
    setResult(null)
    setHistory((past) => past.slice(0, -1))
    setUndone((later) => [...later, boxes])
    setBoxes(before)
    show(boxes, before)
  }

  const redo = () => {
    const after = undone[undone.length - 1]
    if (!after) return
    lastChange.current = null
    setResult(null)
    setUndone((later) => later.slice(0, -1))
    setHistory((past) => [...past, boxes].slice(-HISTORY))
    setBoxes(after)
    show(boxes, after)
  }

  const goTo = (next: number) => {
    if (next < 0 || next >= total) return
    setSelected(null)
    setPage(next)
  }

  /** Un texto nuevo vacío donde se hizo clic, con el estilo del último que se tocó. */
  const addAt = (x: number, y: number, style: BoxStyle) => {
    const id = newId()
    open({ id, page, x, y, text: '', replaces: null, original: null, ...style })
    setSelected(id)
    return id
  }

  /** Un texto nuevo sin clic, para el teclado: a la izquierda, debajo de los que ya hay. */
  const addFree = (style: BoxStyle, width: number, height: number) => {
    const found = texts[page]
    const spans = found && found !== 'failed' ? found.spans : []
    const lines = [
      ...spans.map((span) => span.y),
      ...boxes
        .filter((box) => box.page === page)
        .map((box) => box.y + (box.text.split('\n').length - 1) * box.size * 1.2),
    ]
    const left = spans.length ? Math.min(...spans.map((span) => span.x)) : width * 0.1
    const y = lines.length ? Math.max(...lines) + style.size * 2.4 : height * 0.1
    return addAt(left, Math.min(height - style.size * 0.5, y), style)
  }

  /** Empieza a cambiar un tramo del PDF, de esta página o de `at`, y va ahí. Si ya se
   * estaba cambiando, lo elige. */
  const replace = (index: number, at = page) => {
    const found = texts[at]
    if (!found || found === 'failed') return
    const span = found.spans[index]
    if (at !== page) setPage(at)
    const existing = boxes.find((box) => box.page === at && box.replaces === index)
    if (existing) return setSelected(existing.id)
    if (!span) return
    const id = newId()
    // Un texto con letras disfrazadas que no se pudo leer arranca vacío: lo que dice el
    // archivo no es lo que se ve. Así también cuenta como sin cambios hasta que se escribe.
    const original = span.scrambled ? { ...span, text: '' } : span
    const { x, y, size, text, family, bold, color } = original
    open({ id, page: at, x, y, size, text, family, bold, color, replaces: index, original })
    setSelected(id)
  }

  /** Busca en todas las páginas. Las que todavía no se leyeron se leen ahora, una vez,
   * avisando por cuál va. Si `stale` dice que ya se busca otra cosa, deja de leer. */
  const search = async (
    query: string,
    reading: (page: number) => void,
    stale: () => boolean,
  ): Promise<Hit[] | null> => {
    if (!path || !query.trim()) return []
    const all: (PageText | null)[] = []
    const read: Record<number, PageText | 'failed'> = {}
    // Lo leído se guarda aunque la búsqueda se corte: la próxima no lo vuelve a leer.
    const keep = () => {
      if (Object.keys(read).length && current.current === path) {
        setTexts((known) => ({ ...read, ...known }))
      }
    }
    for (let index = 0; index < total; index++) {
      if (stale()) {
        keep()
        return null
      }
      let found = texts[index]
      if (!found) {
        reading(index + 1)
        found = await pdfText(path, index).catch(() => 'failed' as const)
        read[index] = found
      }
      all.push(found === 'failed' ? null : found)
    }
    keep()
    if (stale() || current.current !== path) return null
    return findSpans(all, query)
  }

  const update = (id: string, patch: Partial<TextBox>, key: string | null = null) =>
    change((all) => all.map((box) => (box.id === id ? { ...box, ...patch } : box)), key)

  /** Saca un texto nuevo, o devuelve un tramo a como estaba. */
  const remove = (id: string) => {
    change((all) => all.filter((box) => box.id !== id))
    setSelected((current) => (current === id ? null : current))
  }

  /** Deja de elegir. Un texto nuevo que quedó vacío no se guarda: se va. */
  const unselect = useCallback(() => {
    setSelected(null)
    lastChange.current = null
    setBoxes((all) => all.filter((box) => box.original || box.text.trim() !== ''))
  }, [])

  const reset = () => {
    setSelected(null)
    change(() => [])
  }

  const edits = boxes.filter(counts)
  const changed = edits.length > 0
  const pageList = [...new Set(edits.map((box) => box.page))].sort((a, b) => a - b)

  const save = async () => {
    if (!path || !changed) return
    setSaving(true)
    let outcome: EditedPdf | { error: JobError }
    try {
      const sent: TextEdit[] = edits.map(
        ({ page, x, y, size, text, family, bold, color, replaces }) => ({
          page,
          x,
          y,
          size,
          text,
          family,
          bold,
          color,
          replaces,
        }),
      )
      outcome = await writePdfText(path, sent, total, suffix, dest)
    } catch (error) {
      outcome = { error: error as JobError }
    }
    setSaving(false)
    if (current.current !== path) return
    setResult(outcome)
    // Lo guardado queda a la vista, sin un texto elegido que invite a seguir tocándolo.
    if ('path' in outcome) setSelected(null)
  }

  const found = texts[page]
  return {
    total,
    page,
    goTo,
    ratio: sizes[page] ? sizes[page].width / sizes[page].height : null,
    // Ancho de la página en puntos. Windows lo da en 96 por pulgada; el PDF cuenta 72.
    points: found && found !== 'failed' ? found.width : (sizes[page]?.width ?? 816) * 0.75,
    text: found && found !== 'failed' ? found : null,
    textFailed: found === 'failed',
    image: image?.page === page ? image.url : undefined,
    failed,
    boxes,
    selected,
    setSelected,
    addAt,
    addFree,
    replace,
    search,
    changes: edits.length,
    changedPages: pageList.length,
    /** Las páginas con cambios, desde 0 y en orden. */
    pageList,
    isChanged: counts,
    update,
    remove,
    unselect,
    undo,
    canUndo: history.length > 0,
    redo,
    canRedo: undone.length > 0,
    reset,
    changed,
    saving,
    result,
    save,
  }
}

export type PdfText = ReturnType<typeof usePdfText>
export type { Family }
