import { useCallback, useEffect, useRef, useState } from 'react'
import { inspectFiles, type FileKind } from '@/lib/ipc'
import { onJobProgress, type FileEntry, type JobStart } from '@/lib/jobs'
import { summarize } from '@/lib/results'

/** Una tarea sobre todos los archivos de un tipo. */
export type Step = [kind: FileKind, start: JobStart]

const blank = { status: undefined, outputPath: null, bytesAfter: null, error: null }

export const useFileQueue = () => {
  const [files, setFiles] = useState<FileEntry[]>([])
  const [skipped, setSkipped] = useState(0)
  const [running, setRunning] = useState(false)
  const jobId = useRef(0)

  useEffect(() => {
    const off = onJobProgress((progress) => {
      if (progress.jobId !== jobId.current) return
      setFiles((current) =>
        current.map((file) =>
          file.path === progress.path
            ? {
                ...file,
                status: progress.status,
                outputPath: progress.outputPath,
                bytesAfter: progress.bytesAfter,
                error: progress.error,
              }
            : file,
        ),
      )
    })
    return () => {
      off.then((fn) => fn())
    }
  }, [])

  const add = useCallback(async (paths: string[]) => {
    if (!paths.length) return
    const result = await inspectFiles(paths)
    setSkipped(result.skipped)
    setFiles((current) => {
      const known = new Set(current.map((file) => file.path))
      return [...current, ...result.files.filter((file) => !known.has(file.path))]
    })
  }, [])

  const remove = useCallback((path: string) => {
    setFiles((current) => current.filter((file) => file.path !== path))
  }, [])

  const clear = useCallback(() => {
    setFiles([])
    setSkipped(0)
  }, [])

  /** Olvida los resultados: se llama cuando cambia lo que se quiere hacer. */
  const forget = useCallback(() => {
    setFiles((current) =>
      current.some((file) => file.status)
        ? current.map((file) => ({ ...file, ...blank }))
        : current,
    )
  }, [])

  /** Corre las tareas una atrás de la otra, cada una sobre los archivos de su tipo
   * y en el orden de la lista. El resumen las cuenta a todas juntas. */
  const run = useCallback(
    async (...steps: Step[]) => {
      const plan = steps
        .map(([kind, start]) => ({
          start,
          paths: files.filter((file) => file.kind === kind).map((file) => file.path),
        }))
        .filter((step) => step.paths.length)
      if (!plan.length) return
      const targets = new Set(plan.flatMap((step) => step.paths))
      setFiles((current) =>
        current.map((file) => ({
          ...file,
          ...blank,
          status: targets.has(file.path) ? ('waiting' as const) : undefined,
        })),
      )
      setRunning(true)
      try {
        for (const step of plan) {
          jobId.current += 1
          await step.start(jobId.current, step.paths)
        }
      } finally {
        setRunning(false)
      }
    },
    [files],
  )

  const { done, total, failed, saved, firstOutput } = summarize(files)

  return {
    files,
    skipped,
    running,
    progress: { done, total },
    saved,
    failed,
    hasResults: !running && done > 0,
    firstOutput,
    add,
    remove,
    clear,
    forget,
    run,
  }
}
