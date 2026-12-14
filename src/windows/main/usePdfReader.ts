import { useCallback, useEffect, useRef, useState } from 'react'
import {
  pdfOcr,
  pdfPages,
  pdfTexts,
  pdfThumbnails,
  type PageSize,
  type PageText,
} from '@/lib/preview'
import { findSpans, type Hit } from '@/lib/search'

/** Una página dibujada: su URL local y el ancho al que se dibujó. */
export type Drawn = { url: string; width: number }

/** Páginas por viaje: de a pocas, las primeras aparecen enseguida. */
const DRAW_BATCH = 3
/** Lo mismo que lee el motor de una vez. */
const TEXT_BATCH = 16
/** Un PDF largo puede tener miles: más que esto no se marca. */
const FIND_LIMIT = 500
/** Resolución de lo que se imprime. */
const PRINT_DPI = 150

const range = (count: number) => Array.from({ length: count }, (_, index) => index)

const chunks = <T>(items: T[], size: number) =>
  range(Math.ceil(items.length / size)).map((at) => items.slice(at * size, at * size + size))

export type Found = { hits: Hit[]; textless: boolean }

/** Un PDF para leer: sus páginas se dibujan y su texto se lee a medida que se ven. */
export const usePdfReader = (path: string) => {
  const [sizes, setSizes] = useState<PageSize[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [drawn, setDrawn] = useState<Record<number, Drawn>>({})
  const [texts, setTexts] = useState<Record<number, PageText | null>>({})
  const drawnNow = useRef(drawn)
  drawnNow.current = drawn
  const textsNow = useRef(texts)
  textsNow.current = texts
  // Lo que ya se pidió: una página no se pide dos veces mientras llega.
  const drawing = useRef(new Map<number, number>())
  const reading = useRef(new Set<number>())
  const current = useRef(path)
  // Las páginas escaneadas se leen con el lector de Windows, de a una: cada página una
  // sola vez, y la siguiente espera a la anterior.
  const scans = useRef(new Map<number, Promise<PageText | null>>())
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    current.current = path
    let live = true
    pdfPages(path)
      .then((found) => {
        if (!live) return
        if (found.length) setSizes(found)
        else setFailed(true)
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
      Object.values(drawnNow.current).forEach((page) => URL.revokeObjectURL(page.url))
      drawing.current.clear()
      reading.current.clear()
      scans.current.clear()
      queue.current = Promise.resolve()
      setSizes(null)
      setFailed(false)
      setDrawn({})
      setTexts({})
    }
  }, [path])

  const empty = (page: PageText | null | undefined) => !page?.spans.length

  /** El texto de una página sin texto propio, leído de su dibujo. */
  const readScan = (index: number) => {
    let found = scans.current.get(index)
    if (!found) {
      found = queue.current.then(() => pdfOcr(path, index).catch(() => null))
      queue.current = found
      scans.current.set(index, found)
    }
    return found
  }

  const keepText = (indexes: number[], found: (PageText | null)[]) =>
    setTexts((known) => ({
      ...known,
      ...Object.fromEntries(indexes.map((index, at) => [index, found[at] ?? null])),
    }))

  /** Dibuja las páginas que hacen falta a ese ancho y lee su texto. */
  const need = useCallback(
    (indexes: number[], width: number) => {
      const blurry = indexes.filter(
        (index) =>
          (drawnNow.current[index]?.width ?? 0) < width &&
          (drawing.current.get(index) ?? 0) < width,
      )
      for (const batch of chunks(blurry, DRAW_BATCH)) {
        batch.forEach((index) => drawing.current.set(index, width))
        pdfThumbnails(path, batch, width)
          .then((urls) => {
            if (current.current !== path) {
              Object.values(urls).forEach((url) => URL.revokeObjectURL(url))
              return
            }
            setDrawn((all) => {
              const next = { ...all }
              for (const [key, url] of Object.entries(urls)) {
                const index = Number(key)
                const before = next[index]
                if (before && before.width >= width) {
                  URL.revokeObjectURL(url)
                  continue
                }
                if (before) URL.revokeObjectURL(before.url)
                next[index] = { url, width }
              }
              return next
            })
          })
          .catch(() => undefined)
          .finally(() =>
            batch.forEach((index) => {
              if (drawing.current.get(index) === width) drawing.current.delete(index)
            }),
          )
      }

      const unread = indexes.filter(
        (index) => !(index in textsNow.current) && !reading.current.has(index),
      )
      for (const batch of chunks(unread, TEXT_BATCH)) {
        batch.forEach((index) => reading.current.add(index))
        pdfTexts(path, batch)
          .catch(() => batch.map(() => null))
          .then((found) => {
            if (current.current !== path) return
            keepText(batch, found)
            batch.forEach((index, at) => {
              if (!empty(found[at])) return
              readScan(index).then((scan) => {
                if (current.current === path && !empty(scan)) keepText([index], [scan])
              })
            })
          })
          .finally(() => batch.forEach((index) => reading.current.delete(index)))
      }
    },
    [path],
  )

  /** Suelta las páginas dibujadas que quedaron lejos de lo que se ve. */
  const release = useCallback((near: (index: number) => boolean) => {
    const far = Object.keys(drawnNow.current)
      .map(Number)
      .filter((index) => !near(index))
    if (!far.length) return
    setDrawn((all) => {
      const next = { ...all }
      for (const index of far) {
        if (!next[index]) continue
        URL.revokeObjectURL(next[index].url)
        delete next[index]
      }
      return next
    })
  }, [])

  const finding = useRef(0)
  /** Busca en todo el PDF. `null`: se buscó otra cosa antes de terminar. */
  const find = useCallback(
    async (query: string, onRead: (page: number) => void): Promise<Found | null> => {
      const token = ++finding.current
      const stale = () => token !== finding.current || current.current !== path
      const total = sizes?.length ?? 0
      const known: Record<number, PageText | null> = { ...textsNow.current }
      const missing = range(total).filter((index) => !(index in known))
      for (const batch of chunks(missing, TEXT_BATCH)) {
        if (stale()) return null
        onRead(batch[0] + 1)
        const found = await pdfTexts(path, batch).catch(() => batch.map(() => null))
        batch.forEach((index, at) => (known[index] = found[at] ?? null))
      }
      // Las páginas escaneadas también se buscan: se leen las que falten.
      for (const index of range(total)) {
        if (!empty(known[index]) || stale()) continue
        onRead(index + 1)
        const scan = await readScan(index)
        if (!empty(scan)) known[index] = scan
      }
      if (current.current === path) {
        // Lo leído ahora no pisa lo que ya tenía texto, y viceversa.
        setTexts((all) => {
          const next = { ...known }
          for (const [key, page] of Object.entries(all)) {
            if (!empty(page) || !(Number(key) in next)) next[Number(key)] = page
          }
          return next
        })
      }
      if (stale()) return null
      const pages = range(total).map((index) => known[index] ?? null)
      return {
        hits: findSpans(pages, query, FIND_LIMIT),
        textless: pages.every((page) => !page?.spans.length),
      }
    },
    [path, sizes],
  )

  const stopFinding = useCallback(() => {
    finding.current++
  }, [])

  /** Todas las páginas dibujadas para imprimir, en orden. `null`: se canceló o falló. */
  const drawForPrint = useCallback(
    async (onDrawn: (count: number) => void, cancelled: () => boolean) => {
      if (!sizes) return null
      const urls: string[] = []
      const drop = () => urls.forEach((url) => URL.revokeObjectURL(url))
      // Cada página a su ancho: una apaisada no sale más chica que las otras.
      for (const [index, size] of sizes.entries()) {
        if (cancelled()) {
          drop()
          return null
        }
        const width = Math.round((size.width / 96) * PRINT_DPI)
        const found = await pdfThumbnails(path, [index], width).catch(() => null)
        const url = found?.[index]
        if (!url) {
          drop()
          return null
        }
        urls.push(url)
        onDrawn(urls.length)
      }
      return urls
    },
    [path, sizes],
  )

  return { sizes, failed, drawn, texts, need, release, find, stopFinding, drawForPrint }
}
