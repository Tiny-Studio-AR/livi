import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PageSize, PageText } from '@/lib/preview'
import { renderWidth, type ReaderZoom } from '@/lib/reader'
import type { Hit } from '@/lib/search'
import { ReaderPage, type PageHit } from '@/ui/molecules'

/** Aire alrededor de las hojas y entre una y otra, en píxeles. */
const PAD = 24
const GAP = 16
/** Ajustada al ancho, la hoja no pasa de esto: más ancha cuesta leer. */
const FIT_MAX = 1000
/** Páginas dibujadas que se guardan antes y después de lo que se ve. */
const KEEP = 8

const none: PageHit[] = []

type PdfReaderProps = {
  sizes: PageSize[]
  drawn: Record<number, { url: string }>
  texts: Record<number, PageText | null>
  zoom: ReaderZoom
  query: string
  hits: Hit[]
  /** El resultado abierto, en `hits`. */
  current: number | null
  /** Ir a una página: `key` cambia en cada pedido, aunque sea la misma página. */
  jump: { page: number; key: number } | null
  pageLabel: (page: number) => string
  onNeed: (pages: number[], width: number) => void
  onRelease: (near: (page: number) => boolean) => void
  /** La página que se está leyendo cambió. */
  onPage: (page: number) => void
  /** Cuánto mide la hoja en pantalla contra su tamaño real, en por ciento. */
  onScale: (percent: number) => void
  onZoom: (step: 1 | -1) => void
}

/** Las páginas de un PDF una debajo de la otra, para leer, elegir texto y buscar. */
export const PdfReader = ({
  sizes,
  drawn,
  texts,
  zoom,
  query,
  hits,
  current,
  jump,
  pageLabel,
  onNeed,
  onRelease,
  onPage,
  onScale,
  onZoom,
}: PdfReaderProps) => {
  const scroller = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)

  useLayoutEffect(() => {
    const box = scroller.current
    if (!box) return
    const observer = new ResizeObserver(() => setRoom(box.clientWidth))
    observer.observe(box)
    setRoom(box.clientWidth)
    return () => observer.disconnect()
  }, [])

  const widest = Math.max(...sizes.map((size) => size.width))
  const scale =
    zoom === 'fit'
      ? Math.max(0.1, Math.min(Math.max(room - PAD * 2, 200), FIT_MAX) / widest)
      : zoom / 100

  useEffect(() => onScale(Math.round(scale * 100)), [scale, onScale])

  // Dónde cae cada hoja, sin preguntarle al navegador: las medidas salen del PDF.
  const layout = useMemo(() => {
    let top = PAD
    return sizes.map((size) => {
      const page = {
        top,
        width: Math.round(size.width * scale),
        height: Math.round(size.height * scale),
      }
      top += page.height + GAP
      return page
    })
  }, [sizes, scale])

  const pageAt = useCallback(
    (y: number) => {
      let low = 0
      let high = layout.length - 1
      while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (layout[middle].top <= y) low = middle
        else high = middle - 1
      }
      return low
    },
    [layout],
  )

  // La hoja que está arriba y cuánto de ella pasó: al cambiar el zoom se vuelve ahí. Al
  // abrir, antes de la primera: se ve el aire de arriba.
  const anchor = useRef({ page: 0, part: -1, across: 0.5 })
  const latest = useRef({ onNeed, onRelease, onPage })
  latest.current = { onNeed, onRelease, onPage }

  const update = useCallback(() => {
    const box = scroller.current
    if (!box || !layout.length) return
    const { scrollTop, clientHeight, scrollLeft, scrollWidth, clientWidth } = box
    const top = pageAt(scrollTop)
    anchor.current = {
      page: top,
      part: (scrollTop - layout[top].top) / Math.max(1, layout[top].height),
      across: scrollWidth > clientWidth ? (scrollLeft + clientWidth / 2) / scrollWidth : 0.5,
    }
    latest.current.onPage(pageAt(scrollTop + clientHeight * 0.3))
    const first = pageAt(scrollTop - clientHeight * 0.5)
    const last = pageAt(scrollTop + clientHeight * 1.5)
    const seen: number[] = []
    for (let page = first; page <= last; page++) seen.push(page)
    const widest = Math.max(...seen.map((page) => layout[page].width))
    latest.current.onNeed(seen, renderWidth(widest, window.devicePixelRatio || 1))
    latest.current.onRelease((page) => page >= first - KEEP && page <= last + KEEP)
  }, [layout, pageAt])

  // Con otro zoom o con la ventana de otro tamaño, se vuelve al mismo lugar del texto.
  useLayoutEffect(() => {
    const box = scroller.current
    if (!box || !layout.length) return
    const { page, part, across } = anchor.current
    const at = layout[Math.min(page, layout.length - 1)]
    box.scrollTop = at.top + part * at.height
    box.scrollLeft = across * box.scrollWidth - box.clientWidth / 2
    update()
  }, [layout, update])

  useEffect(() => {
    const box = scroller.current
    if (!box) return
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    box.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      box.removeEventListener('scroll', onScroll)
    }
  }, [update])

  // Ctrl + rueda acerca y aleja, de a un paso por vez.
  const zoomLatest = useRef(onZoom)
  zoomLatest.current = onZoom
  useEffect(() => {
    const box = scroller.current
    if (!box) return
    let last = 0
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return
      event.preventDefault()
      if (event.timeStamp - last < 90) return
      last = event.timeStamp
      zoomLatest.current(event.deltaY < 0 ? 1 : -1)
    }
    box.addEventListener('wheel', onWheel, { passive: false })
    return () => box.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    const box = scroller.current
    if (!box || !jump || !layout[jump.page]) return
    box.scrollTop = layout[jump.page].top - PAD / 2
  }, [jump, layout])

  // El resultado abierto se trae a la vista si quedó afuera.
  const hit = current === null ? null : hits[current]
  const hitText = hit ? texts[hit.page] : undefined
  useEffect(() => {
    const box = scroller.current
    const span = hit && hitText?.spans[hit.index]
    if (!box || !hit || !span || !hitText) return
    const page = layout[hit.page]
    const k = page.width / hitText.width
    const y = page.top + (span.y - span.size) * k
    if (y < box.scrollTop + 40 || y > box.scrollTop + box.clientHeight - 80) {
      box.scrollTop = y - box.clientHeight * 0.35
    }
    const left = (box.scrollWidth - page.width) / 2 + span.x * k
    if (left < box.scrollLeft || left > box.scrollLeft + box.clientWidth - 40) {
      box.scrollLeft = left - box.clientWidth / 3
    }
  }, [hit, hitText, layout])

  const byPage = useMemo(() => {
    const pages: Record<number, PageHit[]> = {}
    hits.forEach((one, at) => {
      ;(pages[one.page] ??= []).push({ index: one.index, current: at === current })
    })
    return pages
  }, [hits, current])

  return (
    <div
      ref={scroller}
      tabIndex={0}
      data-reader
      className="h-full overflow-auto bg-sidebar focus-visible:outline-none"
    >
      <div
        className="mx-auto flex w-max min-w-full flex-col items-center"
        style={{ padding: PAD, gap: GAP }}
      >
        {layout.map((page, index) => (
          <ReaderPage
            key={index}
            width={page.width}
            height={page.height}
            image={drawn[index]?.url}
            text={texts[index]}
            query={query}
            hits={byPage[index] ?? none}
            label={pageLabel(index)}
          />
        ))}
      </div>
    </div>
  )
}
