import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { ImageOptions } from '@/lib/imageActions'
import type { FileInfo } from '@/lib/ipc'
import type { PdfChoice, PdfLevel, PdfTurn } from '@/lib/pdfActions'

export type JobStatus = 'waiting' | 'working' | 'done' | 'unchanged' | 'error'

export type JobError = 'read' | 'unsupported' | 'decode' | 'encode' | 'write' | 'locked' | 'notext'

export type JobProgress = {
  jobId: number
  path: string
  status: Exclude<JobStatus, 'waiting'>
  outputPath: string | null
  bytesAfter: number | null
  error: JobError | null
}

/** Un archivo de la lista con el resultado de la última tarea, si la hubo. */
export type FileEntry = FileInfo & {
  status?: JobStatus
  outputPath?: string | null
  bytesAfter?: number | null
  error?: JobError | null
}

export type PdfOperation =
  | { kind: 'rotate'; turn: PdfTurn }
  | { kind: 'split' }
  | { kind: 'compress'; level: PdfLevel }
  | { kind: 'images'; format: 'jpg' | 'png' }

/** Arranca una tarea sobre `paths`; el avance llega por `onJobProgress`. */
export type JobStart = (jobId: number, paths: string[]) => Promise<void>

export const processImages =
  (options: ImageOptions): JobStart =>
  (jobId, paths) =>
    invoke('process_images', { jobId, paths, options })

export const processPdfs =
  (operation: PdfOperation): JobStart =>
  (jobId, paths) =>
    invoke('process_pdfs', { jobId, paths, operation })

/** PDF o texto a Markdown, un .md al lado de cada archivo. */
export const toMarkdown: JobStart = (jobId, paths) => invoke('to_markdown', { jobId, paths })

export const mergePdfs: JobStart = (jobId, paths) => invoke('merge_pdfs', { jobId, paths })

/** Todas las imágenes en un PDF, una por página. */
export const imagesToPdf: JobStart = (jobId, paths) => invoke('images_to_pdf', { jobId, paths })

/** La tarea que corresponde a cada opción de PDF (Páginas se guarda aparte). */
export const pdfJob = (choice: Exclude<PdfChoice, { action: 'pages' }>): JobStart => {
  switch (choice.action) {
    case 'merge':
      return mergePdfs
    case 'split':
      return processPdfs({ kind: 'split' })
    case 'rotate':
      return processPdfs({ kind: 'rotate', turn: choice.turn })
    case 'compress':
      return processPdfs({ kind: 'compress', level: choice.level })
    case 'convert':
      return choice.to === 'markdown'
        ? toMarkdown
        : processPdfs({ kind: 'images', format: choice.to })
  }
}

export const onJobProgress = (handler: (progress: JobProgress) => void) =>
  listen<JobProgress>('job-progress', ({ payload }) => handler(payload))

export const isFinished = (status: JobStatus | undefined) =>
  status === 'done' || status === 'unchanged' || status === 'error'
