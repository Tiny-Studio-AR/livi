import { useCallback, useEffect, useRef, useState } from 'react'
import type { Step } from '@/lib/goalSteps'
import { inspectFiles } from '@/lib/ipc'
import { arrayMove } from '@dnd-kit/sortable'
import { cancelJob, onJobProgress, type FileEntry } from '@/lib/jobs'
import { summarize } from '@/lib/results'

const blank = { status: undefined, outputPath: null, bytesAfter: null, error: null }

export const useFileQueue = () => {
  const [files, setFiles] = useState<FileEntry[]>([])
  const [skipped, setSkipped] = useState<string[]>([])
  const [repeated, setRepeated] = useState<string[]>([])
  // La lista que se vació recién: se puede volver a traer hasta que entre otra cosa.
  const [cleared, setCleared] = useState<FileEntry[]>([])
  const latest = useRef(files)
  latest.current = files
  const [running, setRunning] = useState(false)
  // Lo mismo, para leerlo desde funciones que no se vuelven a crear.
  const busy = useRef(false)
  const [cancelled, setCancelled] = useState(false)
  const jobId = useRef(0)
  const stopped = useRef(false)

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

  /** Suma archivos a la lista. Los que ya tienen resultado lo conservan. */
  const add = useCallback(async (paths: string[]) => {
    if (!paths.length) return
    const result = await inspectFiles(paths)
    const known = new Set(latest.current.map((file) => file.path))
    setSkipped(result.skipped)
    setRepeated(result.files.filter((file) => known.has(file.path)).map((file) => file.name))
    if (result.files.every((file) => known.has(file.path))) return
    setCleared([])
    if (!busy.current) setCancelled(false)
    setFiles((current) => {
      const known = new Set(current.map((file) => file.path))
      return [...current, ...result.files.filter((file) => !known.has(file.path))]
    })
  }, [])

  const remove = useCallback((path: string) => {
    setFiles((current) => current.filter((file) => file.path !== path))
  }, [])

  /** Vacía la lista. Lo que había se guarda aparte por si fue sin querer. */
  const clear = useCallback(() => {
    setCleared(latest.current.map((file) => ({ ...file, ...blank })))
    setFiles([])
    setSkipped([])
    setRepeated([])
    setCancelled(false)
  }, [])

  const restore = useCallback(() => {
    setFiles(cleared)
    setCleared([])
  }, [cleared])

  const dismissNotice = useCallback(() => {
    setCleared([])
    setSkipped([])
    setRepeated([])
  }, [])

  /** Cambia la lista por otros archivos: seguir trabajando con lo que se acaba de guardar. */
  const replace = useCallback(
    async (paths: string[]) => {
      setFiles([])
      setCleared([])
      setCancelled(false)
      await add(paths)
    },
    [add],
  )

  /** Pone un archivo en el lugar de otro. Los resultados dejan de valer: el orden cambió. */
  const move = useCallback((from: string, to: string) => {
    setCancelled(false)
    setFiles((current) => {
      const source = current.findIndex((file) => file.path === from)
      const target = current.findIndex((file) => file.path === to)
      if (source < 0 || target < 0) return current
      return arrayMove(current, source, target).map((file) => ({ ...file, ...blank }))
    })
  }, [])

  /** Olvida los resultados: se llama cuando cambia lo que se quiere hacer. Con una
   * tarea en marcha no hace nada: borraría el avance. */
  const forget = useCallback(() => {
    if (busy.current) return
    setCancelled(false)
    setFiles((current) =>
      current.some((file) => file.status)
        ? current.map((file) => ({ ...file, ...blank }))
        : current,
    )
  }, [])

  /** Corre las tareas una atrás de la otra, cada una sobre los archivos de sus tipos
   * y en el orden de la lista. El resumen las cuenta a todas juntas. Con `only`, toca
   * nada más que esos archivos y el resto conserva su resultado. */
  const run = useCallback(
    async (steps: Step[], only?: Set<string>) => {
      const plan = steps
        .map(([kinds, start]) => ({
          start,
          paths: files
            .filter((file) => kinds.includes(file.kind) && (only?.has(file.path) ?? true))
            .map((file) => file.path),
        }))
        .filter((step) => step.paths.length)
      if (!plan.length) return
      const targets = new Set(plan.flatMap((step) => step.paths))
      setFiles((current) =>
        current.map((file) =>
          targets.has(file.path)
            ? { ...file, ...blank, status: 'waiting' as const }
            : only
              ? file
              : { ...file, ...blank },
        ),
      )
      stopped.current = false
      busy.current = true
      setCancelled(false)
      setRunning(true)
      try {
        for (const step of plan) {
          if (stopped.current) break
          jobId.current += 1
          await step.start(jobId.current, step.paths)
        }
      } finally {
        busy.current = false
        setRunning(false)
        if (stopped.current) {
          // Lo que no llegó a terminar vuelve a quedar sin resultado.
          setFiles((current) =>
            current.map((file) =>
              file.status === 'waiting' || file.status === 'working' ? { ...file, ...blank } : file,
            ),
          )
        }
      }
    },
    [files],
  )

  /** Termina lo que cada hilo tiene entre manos y no empieza nada más. */
  const cancel = useCallback(() => {
    stopped.current = true
    setCancelled(true)
    cancelJob(jobId.current).catch(() => undefined)
  }, [])

  const { done, total, failed, saved, firstOutput } = summarize(files)

  return {
    files,
    skipped,
    repeated,
    canRestore: cleared.length > 0,
    restore,
    running,
    cancelled: cancelled && !running,
    progress: { done, total },
    saved,
    failed,
    hasResults: !running && done > 0,
    firstOutput,
    add,
    remove,
    clear,
    dismissNotice,
    replace,
    move,
    cancel,
    forget,
    run,
  }
}
