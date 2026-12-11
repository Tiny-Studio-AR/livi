import { invoke } from '@tauri-apps/api/core'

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

/** Si falla, rechaza con un código de JobError. */
export const editPdf = (path: string, pages: PageEdit[], total: number) =>
  invoke<EditedPdf>('edit_pdf', { path, pages, total })
