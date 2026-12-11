import { useCallback, useEffect, useRef, useState } from 'react'
import { inspectFiles, type FileKind } from '@/lib/ipc'
import { isFinished, onJobProgress, type FileEntry, type JobStart } from '@/lib/jobs'

export const useFileQueue = () => {
  const [files, setFiles] = useState<FileEntry[]>([])
  const [skipped, setSkipped] = useState(0)
  const [running, setRunning] = useState(false)
  const [lastKind, setLastKind] = useState<FileKind | null>(null)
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
    setLastKind(null)
  }, [])

  /** Olvida los resultados: se llama cuando cambia lo que se quiere hacer. */
  const forget = useCallback(() => {
    setLastKind(null)
    setFiles((current) =>
      current.some((file) => file.status)
        ? current.map((file) => ({
            ...file,
            status: undefined,
            outputPath: null,
            bytesAfter: null,
            error: null,
          }))
        : current,
    )
  }, [])

  /** Corre una tarea sobre todos los archivos de un tipo, en el orden de la lista. */
  const run = useCallback(
    async (kind: FileKind, start: JobStart) => {
      const paths = files.filter((file) => file.kind === kind).map((file) => file.path)
      if (!paths.length) return
      jobId.current += 1
      const targets = new Set(paths)
      setFiles((current) =>
        current.map((file) =>
          targets.has(file.path)
            ? { ...file, status: 'waiting', outputPath: null, bytesAfter: null, error: null }
            : file,
        ),
      )
      setLastKind(kind)
      setRunning(true)
      try {
        await start(jobId.current, paths)
      } finally {
        setRunning(false)
      }
    },
    [files],
  )

  const targets = lastKind ? files.filter((file) => file.kind === lastKind) : []
  const finished = targets.filter((file) => isFinished(file.status))
  const failed = finished.filter((file) => file.status === 'error').length
  const saved = finished.reduce(
    (sum, file) =>
      file.status === 'done' && file.bytesAfter != null ? sum + file.bytes - file.bytesAfter : sum,
    0,
  )

  return {
    files,
    skipped,
    running,
    lastKind,
    progress: { done: finished.length, total: targets.length },
    saved,
    failed,
    hasResults: !running && finished.length > 0,
    firstOutput: targets.find((file) => file.outputPath)?.outputPath ?? null,
    add,
    remove,
    clear,
    forget,
    run,
  }
}
