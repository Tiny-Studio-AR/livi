import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ImageOptions } from '@/lib/imageActions'
import { inspectFiles } from '@/lib/ipc'
import { isFinished, onJobProgress, processImages, type FileEntry } from '@/lib/jobs'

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

  const images = useMemo(() => files.filter((file) => file.kind === 'image'), [files])

  const runImages = useCallback(
    async (options: ImageOptions) => {
      const paths = images.map((file) => file.path)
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
      setRunning(true)
      try {
        await processImages(jobId.current, paths, options)
      } finally {
        setRunning(false)
      }
    },
    [images],
  )

  const finished = images.filter((file) => isFinished(file.status))
  const saved = finished.reduce(
    (sum, file) =>
      file.status === 'done' && file.bytesAfter != null ? sum + file.bytes - file.bytesAfter : sum,
    0,
  )

  return {
    files,
    images,
    skipped,
    running,
    progress: { done: finished.length, total: images.length },
    saved,
    hasResults: !running && finished.length > 0,
    add,
    remove,
    clear,
    runImages,
  }
}
