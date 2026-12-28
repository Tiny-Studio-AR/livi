import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { FileInfo } from '@/lib/ipc'

export type JobStatus = 'waiting' | 'working' | 'done' | 'unchanged' | 'error'

export type JobError =
  | 'read'
  | 'unsupported'
  | 'decode'
  | 'encode'
  | 'write'
  | 'folder'
  | 'codec'
  | 'locked'
  | 'notext'
  | 'nomark'
  | 'empty'
  | 'limit'
  | 'letters'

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

export type ImageFormat = 'jpg' | 'png' | 'webp' | 'avif'

export type ImageOptions = {
  /** `null` mantiene el formato de origen. */
  format: ImageFormat | null
  quality: number
  maxSide: number | null
}

/** Buena calidad se nota poco; lo más liviano es para mandar por mail o subir a un formulario. */
export type PdfLevel = 'balanced' | 'smallest'

export type PdfOperation =
  | { kind: 'split' }
  | { kind: 'compress'; level: PdfLevel }
  | { kind: 'images'; format: 'jpg' | 'png' }
  | { kind: 'unmark' }

/** Arranca una tarea sobre `paths`; el avance llega por `onJobProgress`. */
export type JobStart = (jobId: number, paths: string[]) => Promise<void>

/** La carpeta elegida en Configuración para todo lo nuevo. Sin carpeta, cada archivo
 * va al lado de su original. */
export type Dest = string | null

// En todas, `suffix` es lo que se agrega al nombre del original: dice qué se le hizo.

/** Con `lighter` (comprimir) no se guarda nada que pese igual o más que el original. */
export const processImages =
  (options: ImageOptions, suffix: string, dest: Dest, lighter = false): JobStart =>
  (jobId, paths) =>
    invoke('process_images', { jobId, paths, options, lighter, suffix, dest })

/** Cada imagen en su propio PDF de una página. */
export const imagesToPdfs =
  (suffix: string, dest: Dest): JobStart =>
  (jobId, paths) =>
    invoke('images_to_pdfs', { jobId, paths, suffix, dest })

export const processPdfs =
  (operation: PdfOperation, suffix: string, dest: Dest): JobStart =>
  (jobId, paths) =>
    invoke('process_pdfs', { jobId, paths, operation, suffix, dest })

/** PDF o texto a Markdown, un .md por archivo. */
export const toMarkdown =
  (suffix: string, dest: Dest): JobStart =>
  (jobId, paths) =>
    invoke('to_markdown', { jobId, paths, suffix, dest })

/** Cada CSV o TSV a Excel, PDF o Markdown. */
export const convertTables =
  (target: 'xlsx' | 'pdf' | 'markdown', suffix: string, dest: Dest): JobStart =>
  (jobId, paths) =>
    invoke('convert_tables', { jobId, paths, target, suffix, dest })

/** PDF e imágenes en un solo PDF, en el orden recibido. Cada imagen ocupa una página.
 * Con `name` el PDF lleva ese nombre en vez del nombre del primer archivo. */
export const joinFiles =
  (suffix: string, dest: Dest, name?: string): JobStart =>
  (jobId, paths) =>
    invoke('join_files', { jobId, paths, suffix, name: name?.trim() || null, dest })

/** Los archivos que todavía no empezaron no se procesan. */
export const cancelJob = (jobId: number) => invoke<void>('cancel_job', { jobId })

export const onJobProgress = (handler: (progress: JobProgress) => void) =>
  listen<JobProgress>('job-progress', ({ payload }) => handler(payload))
