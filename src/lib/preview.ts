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

/** Si falla, rechaza con un código de JobError. */
export const editPdf = (
  path: string,
  pages: PageEdit[],
  total: number,
  suffix: string,
  dest: Dest,
) => invoke<EditedPdf>('edit_pdf', { path, pages, total, suffix, dest })
