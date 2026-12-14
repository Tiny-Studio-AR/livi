import type { Span } from './preview.ts'
import { fold } from './search.ts'

/** Los pasos del zoom, en por ciento del tamaño real de la hoja. */
export const readerZooms = [50, 67, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400]

/** `fit`: la hoja ocupa el ancho de la ventana, hasta un tope cómodo para leer. */
export type ReaderZoom = number | 'fit'

/** El paso de zoom siguiente o el anterior al de ahora. */
export const stepZoom = (current: number, step: 1 | -1) => {
  if (step > 0) return readerZooms.find((zoom) => zoom > current + 0.5) ?? readerZooms.at(-1)!
  return [...readerZooms].reverse().find((zoom) => zoom < current - 0.5) ?? readerZooms[0]
}

/** El ancho al que se dibuja la página, en escalones de 256 px: un cambio chico de
 * ventana no la vuelve a pedir. */
export const renderWidth = (cssWidth: number, pixelRatio: number) =>
  Math.min(4000, Math.max(256, Math.ceil((cssWidth * pixelRatio) / 256) * 256))

/** Lo que va entre un tramo y el siguiente al copiar: un salto de renglón, un espacio
 * o nada. */
export const gapBetween = (a: Span, b: Span): '' | ' ' | '\n' => {
  const size = Math.min(a.size, b.size)
  if (Math.abs(b.y - a.y) > size * 0.5) return '\n'
  if (/\s$/.test(a.text) || /^\s/.test(b.text)) return ''
  return b.x - (a.x + a.width) > size * 0.12 ? ' ' : ''
}

/** Qué letras del tramo son lo buscado. */
export const hitRange = (text: string, query: string) => {
  const wanted = fold(query.trim())
  const at = wanted ? fold(text).indexOf(wanted) : -1
  if (at < 0) return null
  return { from: at, to: Math.min(text.length, at + wanted.length) }
}
