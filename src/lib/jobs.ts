import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { ImageOptions } from '@/lib/imageActions'
import type { FileInfo } from '@/lib/ipc'

export type JobStatus = 'waiting' | 'working' | 'done' | 'unchanged' | 'error'

export type JobError = 'read' | 'unsupported' | 'decode' | 'encode' | 'write'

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

export const processImages = (jobId: number, paths: string[], options: ImageOptions) =>
  invoke<void>('process_images', { jobId, paths, options })

export const onJobProgress = (handler: (progress: JobProgress) => void) =>
  listen<JobProgress>('job-progress', ({ payload }) => handler(payload))

export const isFinished = (status: JobStatus | undefined) =>
  status === 'done' || status === 'unchanged' || status === 'error'
