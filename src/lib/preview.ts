import { invoke } from '@tauri-apps/api/core'
import type { Dest } from '@/lib/jobs'

export type PageSize = { width: number; height: number }

export type PageEdit = { index: number; rotate: number }

/** Una página mientras se edita. id queda fijo aunque cambie de lugar. */
export type PageItem = PageEdit & { id: string; removed: boolean }

export type EditedPdf = { path: string; bytes: number }

export const pdfPages = (path: string) => invoke<PageSize[]>('pdf_pages', { path })

/** PNG de la página como URL local; hay que liberarla con `URL.revokeObjectURL`. */
export const pdfThumbnail = async (path: string, index: number, width: number) => {
  const bytes = await invoke<ArrayBuffer>('pdf_thumbnail', { path, index, width })
  return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }))
}

/** Miniaturas de varias páginas en un solo viaje, como URL locales por número de página.
 * La que no se pudo dibujar no viene. */
export const pdfThumbnails = async (path: string, indexes: number[], width: number) => {
  const buffer = await invoke<ArrayBuffer>('pdf_thumbnails', { path, indexes, width })
  const view = new DataView(buffer)
  const urls: Record<number, string> = {}
  let at = 0
  // Por cada página: su número, el largo del PNG y el PNG.
  while (at + 8 <= buffer.byteLength) {
    const index = view.getUint32(at, true)
    const length = view.getUint32(at + 4, true)
    at += 8
    if (length) {
      const png = buffer.slice(at, at + length)
      urls[index] = URL.createObjectURL(new Blob([png], { type: 'image/png' }))
    }
    at += length
  }
  return urls
}

export type Family = 'sans' | 'serif' | 'mono'

export type Rgb = [number, number, number]

/** Un tramo de texto de la página, en puntos desde arriba a la izquierda de la página como
 * se ve. `y` es la línea de base. */
export type Span = {
  x: number
  y: number
  width: number
  size: number
  text: string
  family: Family
  bold: boolean
  color: Rgb
  /** El nombre de la letra original. */
  font: string
  /** La fuente disfraza sus letras y no se pudo leer lo que se ve: el texto no es el real. */
  scrambled: boolean
}

export type PageText = {
  width: number
  height: number
  spans: Span[]
  /** Pedazos de texto girado que no se pueden cambiar. */
  turned: number
  /** El PDF tiene firma digital: guardar la invalida. */
  signed: boolean
}

/** Un texto para escribir. Con `replaces`, ocupa el lugar de ese tramo de la página. */
export type TextEdit = {
  page: number
  x: number
  y: number
  size: number
  text: string
  family: Family
  bold: boolean
  color: Rgb
  replaces: number | null
}

/** Si falla, rechaza con un código de JobError. */
export const pdfText = (path: string, index: number) =>
  invoke<PageText>('pdf_text', { path, index })

/** El texto de varias páginas con una sola lectura del PDF. La que no existe viene en
 * null. Si falla, rechaza con un código de JobError. */
export const pdfTexts = (path: string, indexes: number[]) =>
  invoke<(PageText | null)[]>('pdf_texts', { path, indexes })

/** El texto de una página escaneada, leído con el lector de Windows. Si falla,
 * rechaza con un código de JobError. */
export const pdfOcr = (path: string, index: number) => invoke<PageText>('pdf_ocr', { path, index })

/** Si falla, rechaza con un código de JobError. */
export const writePdfText = (
  path: string,
  edits: TextEdit[],
  total: number,
  suffix: string,
  dest: Dest,
) => invoke<EditedPdf>('write_pdf_text', { path, edits, total, suffix, dest })

/** Si falla, rechaza con un código de JobError. */
export const editPdf = (
  path: string,
  pages: PageEdit[],
  total: number,
  suffix: string,
  dest: Dest,
) => invoke<EditedPdf>('edit_pdf', { path, pages, total, suffix, dest })
