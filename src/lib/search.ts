import type { PageText } from './preview'

/** Un texto del PDF que coincide con lo buscado. */
export type Hit = { page: number; index: number; text: string }

/** Sin mayúsculas ni tildes: "perez" encuentra "Pérez". */
export const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Los tramos que contienen lo buscado, en orden de página y de lectura. */
export const findSpans = (pages: (PageText | null)[], query: string, limit = 50): Hit[] => {
  const wanted = fold(query.trim())
  if (!wanted) return []
  const hits: Hit[] = []
  pages.forEach((found, page) => {
    found?.spans.forEach((span, index) => {
      if (hits.length < limit && fold(span.text).includes(wanted)) {
        hits.push({ page, index, text: span.text })
      }
    })
  })
  return hits
}
