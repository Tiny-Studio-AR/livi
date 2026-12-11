import type { FileEntry, JobStatus } from './jobs.ts'

export const isFinished = (status: JobStatus | undefined) =>
  status === 'done' || status === 'unchanged' || status === 'error'

/** Cómo va la última tarea, contando todos los archivos que tocó, del tipo que sean. */
export const summarize = (files: FileEntry[]) => {
  const tracked = files.filter((file) => file.status)
  const finished = tracked.filter((file) => isFinished(file.status))
  return {
    done: finished.length,
    total: tracked.length,
    failed: finished.filter((file) => file.status === 'error').length,
    saved: finished.reduce(
      (sum, file) =>
        file.status === 'done' && file.bytesAfter != null
          ? sum + file.bytes - file.bytesAfter
          : sum,
      0,
    ),
    firstOutput: tracked.find((file) => file.outputPath)?.outputPath ?? null,
  }
}
