import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open } from '@tauri-apps/plugin-dialog'
import { revealItemInDir } from '@tauri-apps/plugin-opener'
import {
  ArrowLeft,
  ChevronLeft,
  Search,
  ChevronRight,
  Eye,
  Plus,
  Redo2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import {
  canRun,
  defaultSettings,
  fileKinds,
  goalsFor,
  touches,
  type Counts,
  type Goal,
  type Settings,
  type TableTarget,
} from '@/lib/goals'
import { stepsFor } from '@/lib/goalSteps'
import { useT, type Lang } from '@/lib/i18n'
import { clipboardFiles, launchFiles, type FileKind, type Launch } from '@/lib/ipc'
import type { Prefs } from '@/lib/prefs'
import { loadSettings, saveSettings } from '@/lib/remember'
import { shortcutOf } from '@/lib/shortcuts'
import { rowPlan } from '@/lib/rowPlan'
import type { Hit } from '@/lib/search'
import { findUpdate } from '@/lib/update'
import type { Family, Rgb } from '@/lib/preview'
import { unwritable } from '@/lib/winAnsi'
import { Button, IconButton, Segmented, Select, TextField, Tooltip } from '@/ui/atoms'
import { Credit, DropZone, EmptyQueue, Logo, UpdateBar } from '@/ui/molecules'
import {
  DiscardDialog,
  FileList,
  GoalPanel,
  HelpDialog,
  PageGrid,
  SettingsDialog,
  TextCanvas,
  TightDialog,
  Welcome,
} from '@/ui/organisms'
import { AppLayout } from '@/ui/templates/AppLayout'
import { ReaderView } from './ReaderView'
import { TableView } from './TableView'
import { useFileQueue } from './useFileQueue'
import { usePdfPages } from './usePdfPages'
import { DEFAULT_SIZE, sizeRange, usePdfText, type BoxStyle } from './usePdfText'

const extensions = [
  'pdf',
  'jpg',
  'jpeg',
  'jfif',
  'jpe',
  'png',
  'webp',
  'avif',
  'heic',
  'heif',
  'bmp',
  'gif',
  'tif',
  'tiff',
  'txt',
  'md',
  'csv',
  'tsv',
]

/** Con varios archivos elegidos, el Explorador puede mandarlos de a uno: se espera
 * este rato sin novedades antes de comprimir. */
const ARRIVAL_PAUSE = 400

/** Por debajo de este ahorro se sugiere una opción que achique más. */
const SMALL_SAVING = 0.1

const isTable = (path: string) => /\.[ct]sv$/i.test(path)
const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path
/** Cuántos archivos de cada tipo, contados con `count`. */
const countsBy = (count: (kind: FileKind) => number): Counts => ({
  image: count('image'),
  pdf: count('pdf'),
  text: count('text'),
  table: count('table'),
})
const stem = (name: string) => name.replace(/\.[^.]+$/, '')

/** Los colores del texto nuevo: los de una birome y el de corregir. */
const inks: { key: 'black' | 'blue' | 'red'; color: Rgb }[] = [
  { key: 'black', color: [0, 0, 0] },
  { key: 'blue', color: [0.05, 0.2, 0.6] },
  { key: 'red', color: [0.75, 0.1, 0.1] },
]

/** Cuánto se puede acercar la página al editar texto: `page` la deja entera a la vista, 1
 * la ajusta al ancho. */
type Zoom = number | 'page'
const zooms: Zoom[] = ['page', 1, 1.25, 1.5, 2, 3]

const sameColor = (a: Rgb, b: Rgb) => a.every((part, index) => Math.abs(part - b[index]) < 0.01)

/** Las letras del PDF: las de siempre, que cualquier lector tiene. */
const families: { value: Family; label: string }[] = [
  { value: 'sans', label: 'Arial' },
  { value: 'serif', label: 'Times' },
  { value: 'mono', label: 'Courier' },
]

/** Cuántos resultados de una búsqueda se listan; para más, se afina lo buscado. */
const SHOWN_HITS = 6

const PRIVACY = 'https://github.com/Tiny-Studio-AR/livi/blob/main/'

type MainWindowProps = {
  lang: Lang
  prefs: Prefs
  onPrefs: (patch: Partial<Prefs>) => void
}

export const MainWindow = ({ lang, prefs, onPrefs }: MainWindowProps) => {
  const t = useT()
  const locale = lang === 'es' ? 'es-AR' : 'en-US'
  // La carpeta elegida para todo lo nuevo, por su nombre: es lo que se lee en los textos.
  const folder = prefs.dest ? baseName(prefs.dest) || prefs.dest : undefined
  const queue = useFileQueue()
  const { add, forget, running } = queue
  const busy = useRef(running)
  busy.current = running
  const [over, setOver] = useState(false)
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [settings, setSettings] = useState(loadSettings)
  const [joinName, setJoinName] = useState('')
  const [filter, setFilter] = useState<FileKind | 'all'>('all')
  const [pickedGoal, setPickedGoal] = useState<Goal | null>(null)
  // El objetivo de la última tarea: decide qué se dice al terminar.
  const [ran, setRan] = useState<Goal | null>(null)
  // El PDF elegido en cada modo: Editar páginas y Editar texto no se pisan.
  const [pickedPdf, setPickedPdf] = useState<string | null>(null)
  const [pickedText, setPickedText] = useState<string | null>(null)
  /** El PDF o la tabla que se abrió para leer: ocupa toda la ventana. */
  const [viewing, setViewing] = useState<string | null>(null)
  // El PDF cuyas páginas se abrieron: sigue cargado al pasar por otro objetivo.
  const [openedPdf, setOpenedPdf] = useState<string | null>(null)
  // El PDF cuyo texto se empezó a cambiar: sigue abierto al pasar por otro objetivo.
  const [openedText, setOpenedText] = useState<string | null>(null)
  // Cómo sale el próximo texto nuevo: como el último que se tocó.
  const [writeStyle, setWriteStyle] = useState<BoxStyle>({
    size: DEFAULT_SIZE,
    family: 'sans',
    bold: false,
    color: [0, 0, 0],
  })
  // Cuánto se acerca la página al editar texto, y los textos que no entran en su lugar.
  const [zoom, setZoom] = useState<Zoom>(1)
  // La página como era, para comparar antes de guardar.
  const [showOriginal, setShowOriginal] = useState(false)
  // Se pidió guardar con textos que no entran: se pregunta antes.
  const [tight, setTight] = useState(0)
  // Cuánto mide la hoja en pantalla contra el papel, en por ciento.
  const [scale, setScale] = useState(100)
  // Por página, porque cada página se mide cuando está a la vista.
  const [overflowByPage, setOverflowByPage] = useState<Record<number, string[]>>({})
  // El número de página mientras se escribe.
  const [pageDraft, setPageDraft] = useState<string | null>(null)
  // El tamaño mientras se escribe: "1" o "10," todavía no son un tamaño.
  const [sizeDraft, setSizeDraft] = useState<string | null>(null)
  // Lo que se iba a hacer cuando había cambios sin guardar, y en qué se estaban haciendo.
  const [pending, setPending] = useState<{
    action: () => void
    closes: boolean
    goal: 'pages' | 'write'
  } | null>(null)
  // Llegaron archivos con una tarea en marcha: no entran, y se avisa.
  const [refused, setRefused] = useState(false)
  const ranLatest = useRef(ran)
  ranLatest.current = ran

  // La bienvenida aparece la primera vez. Hasta saber si Livi se abrió con archivos no
  // se decide (`null`): quien vino a hacer algo no la ve.
  const [welcome, setWelcome] = useState<boolean | null>(prefs.onboarded ? false : null)
  const leaveWelcome = () => {
    setWelcome(false)
    if (!prefs.onboarded) onPrefs({ onboarded: true })
  }
  const leaveLatest = useRef(leaveWelcome)
  leaveLatest.current = leaveWelcome

  /** Suma archivos. La lista vuelve a mostrarse entera y la bienvenida se corre. */
  const take = useCallback(
    (paths: string[]) => {
      if (!paths.length) return Promise.resolve()
      leaveLatest.current()
      setFilter('all')
      // A un PDF ya juntado no se le suma nada: hay que armarlo de nuevo.
      if (ranLatest.current === 'join') forget()
      return add(paths)
    },
    [add, forget],
  )

  // Con una tarea en marcha no entran archivos: los botones de agregar también esperan.
  useEffect(() => {
    const off = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === 'enter' || payload.type === 'over') setOver(!busy.current)
      if (payload.type === 'leave') setOver(false)
      if (payload.type === 'drop') {
        setOver(false)
        if (busy.current) setRefused(true)
        else {
          // Lo que se suelta va a la lista: el visor se cierra para verlo.
          setViewing(null)
          take(payload.paths)
        }
      }
    })
    return () => {
      off.then((fn) => fn())
    }
  }, [take])

  useEffect(() => {
    if (!running) setRefused(false)
  }, [running])

  // "Comprimir con Livi" del Explorador: los archivos llegan con la orden de comprimir.
  // `arrived` junta los que faltan comprimir; `arrivals` avisa cada vez que llega una tanda.
  const arrived = useRef<string[]>([])
  const [arrivals, setArrivals] = useState(0)
  const receive = useCallback(
    async (launch: Launch) => {
      await take(launch.files)
      // Un PDF o una tabla, con doble clic o Abrir con: se abre para leerlo.
      const [only] = launch.files
      if (
        !launch.compress &&
        launch.files.length === 1 &&
        (/\.pdf$/i.test(only) || isTable(only))
      ) {
        setViewing(only)
        return
      }
      if (!launch.compress || !launch.files.length) return
      arrived.current.push(...launch.files)
      setArrivals((count) => count + 1)
    },
    [take],
  )

  useEffect(() => {
    launchFiles()
      .then(receive)
      .catch(() => undefined)
      .finally(() => setWelcome((shown) => shown ?? true))
    const off = listen('open-files', () => launchFiles().then(receive))
    return () => {
      off.then((fn) => fn())
    }
  }, [receive])

  useEffect(() => {
    findUpdate().then((update) => setUpdateVersion(update?.version ?? null))
  }, [])

  const pick = async () => {
    const picked = await open({
      multiple: true,
      filters: [{ name: t('picker.filter'), extensions }],
    })
    if (picked) take(picked)
  }

  const { files, cancelled, progress, saved, failed, hasResults, skipped, repeated, firstOutput } =
    queue
  // Lo que se puede hacer sale de toda la lista: el filtro no cambia el objetivo.
  const allOf = (kind: FileKind) => files.filter((file) => file.kind === kind).length
  const kinds = fileKinds.filter((kind) => allOf(kind) > 0)
  const goals = goalsFor(countsBy(allOf))
  const goal = pickedGoal && goals.includes(pickedGoal) ? pickedGoal : (goals[0] ?? null)
  const editing = goal === 'pages'
  const writing = goal === 'write'

  // Con más de un tipo de archivo se puede trabajar con uno solo, de los que el objetivo
  // toca: lo que se ve en la lista es lo que se usa.
  const scope =
    filter !== 'all' && kinds.length > 1 && kinds.includes(filter) && goal && touches(goal, filter)
      ? filter
      : 'all'
  const shown = scope === 'all' ? files : files.filter((file) => file.kind === scope)

  const count = (kind: FileKind) => shown.filter((file) => file.kind === kind).length
  const counts = countsBy(count)
  // Lo que salió de una tarea y después se abrió no cuenta como pendiente.
  const made = new Set(files.flatMap((file) => file.outputPath ?? []))
  // Lo que el objetivo toca y quedó sin hacer: llegó después de un resultado o la tarea
  // se canceló antes. Se hace solo eso, sin repetir lo que ya está guardado.
  const waiting =
    goal && !editing && !writing && goal !== 'join'
      ? shown.filter((file) => touches(goal, file.kind) && !file.status && !made.has(file.path))
      : []
  const rest = !running && waiting.length > 0 && files.some((file) => file.status)
  const left = (kind: FileKind) => waiting.filter((file) => file.kind === kind).length
  const pdfs = files.filter((file) => file.kind === 'pdf')
  // Lo elegido, si no lo que ya estaba abierto: reordenar la lista no cambia de PDF.
  const pdfAt = (path: string | null) => pdfs.find((file) => file.path === path)
  const pagesFile = pdfAt(pickedPdf) ?? pdfAt(openedPdf) ?? pdfs[0]
  const textFile = pdfAt(pickedText) ?? pdfAt(openedText) ?? pdfs[0]
  const edited = editing ? pagesFile : pdfs.find((file) => file.path === openedPdf)
  const pages = usePdfPages(edited?.path ?? null, t('name.pages'), prefs.dest)
  const texted = writing ? textFile : pdfs.find((file) => file.path === openedText)
  const text = usePdfText(texted?.path ?? null, t('name.write'), prefs.dest)
  const total = shown.reduce((sum, file) => sum + file.bytes, 0)

  useEffect(() => {
    if (editing && pagesFile) setOpenedPdf(pagesFile.path)
    if (writing && textFile) setOpenedText(textFile.path)
  }, [editing, writing, pagesFile, textFile])

  // Comprime lo que llegó con lo que menos cambia el archivo: mismo formato y tamaño
  // en imágenes, buena calidad en PDF. Después se puede elegir otra cosa y repetir.
  const compressArrived = () => {
    const only = new Set(arrived.current)
    arrived.current = []
    const gentle: Settings = { ...settings, preset: 'weight', level: 'balanced' }
    setSettings(gentle)
    setPickedGoal('shrink')
    setRan('shrink')
    queue.run(stepsFor('shrink', gentle, t, prefs.dest), only)
  }
  const compressLatest = useRef(compressArrived)
  compressLatest.current = compressArrived

  useEffect(() => {
    if (!arrivals || running || !files.length) return
    const timer = setTimeout(() => {
      setArrivals(0)
      compressLatest.current()
    }, ARRIVAL_PAUSE)
    return () => clearTimeout(timer)
  }, [arrivals, running, files.length])

  // Cambiar lo que se quiere hacer deja de lado los resultados anteriores.
  const pickGoal = (next: Goal) => {
    forget()
    setPickedGoal(next)
  }
  const changeSettings = (next: Settings) => {
    forget()
    setSettings(next)
    saveSettings(next)
  }
  // Lo que Windows no acepta en un nombre no llega a escribirse.
  const changeJoinName = (next: string) => {
    forget()
    setJoinName(next.replace(/[\\/:*?"<>|]/g, ''))
  }
  const reveal = (path: string) => revealItemInDir(path).catch(() => undefined)
  const run = () => {
    if (!goal || goal === 'pages' || goal === 'write') return
    setRan(goal)
    const only = rest
      ? new Set(waiting.map((file) => file.path))
      : scope === 'all'
        ? undefined
        : new Set(shown.map((file) => file.path))
    queue.run(stepsFor(goal, settings, t, prefs.dest, joinName), only)
  }
  /** Vuelve a intentar con un solo archivo, con lo que está elegido ahora. */
  const retry = (path: string) => {
    if (!goal || goal === 'pages' || goal === 'write' || running) return
    setRan(goal)
    queue.run(stepsFor(goal, settings, t, prefs.dest, joinName), new Set([path]))
  }
  const pickFilter = (next: FileKind | 'all') => {
    forget()
    setFilter(next)
  }

  const weightText = () => {
    if (saved >= 1024) return t('result.saved', formatBytes(saved, locale))
    if (saved < 0) return t('result.grew', formatBytes(-saved, locale))
    return saved > 0 ? t('result.barely') : t('result.same')
  }
  // Si comprimir bajó poco y queda una opción más fuerte, se la nombra.
  const hint = () => {
    const before = files.reduce(
      (sum, file) =>
        file.status === 'done' || file.status === 'unchanged' ? sum + file.bytes : sum,
      0,
    )
    if (!before || saved / before >= SMALL_SAVING) return null
    if (counts.image && settings.preset === 'weight') return t('result.hint.images')
    if (counts.pdf && settings.level === 'balanced') return t('result.hint.pdf')
    return null
  }
  const doneText = () => {
    switch (ran) {
      case 'join':
        return t('result.merged', baseName(firstOutput ?? ''))
      case 'unmark':
        if (!firstOutput) return t('error.nomark')
        if (made.size === 1) {
          return t('result.savedAs', baseName(firstOutput))
        }
        return folder ? t('result.convertedIn', folder) : t('result.converted')
      case 'convert':
        if (!firstOutput) return t('result.none.markdown')
        // Un solo archivo nuevo se nombra; las páginas de un PDF van en una carpeta.
        if (made.size === 1 && /\.\w+$/.test(baseName(firstOutput))) {
          return t('result.savedAs', baseName(firstOutput))
        }
        return folder ? t('result.convertedIn', folder) : t('result.converted')
      case 'shrink':
        // Nada se guardó: se dice, y si hay otra opción para probar, cuál.
        if (!firstOutput) {
          return counts.pdf ? t(`result.none.${settings.level}`) : t('result.none.light')
        }
        return [weightText(), hint()].filter(Boolean).join(' ')
      case 'resize':
        return weightText()
      default:
        return t('result.same')
    }
  }
  const failedText = failed === 1 ? t('result.failed.one') : t('result.failed.many', failed)
  // Lo que salió bien y lo que no, los dos a la vista.
  const resultText = () =>
    failed === 0 ? doneText() : firstOutput ? `${doneText()} ${failedText}` : failedText

  const pagesStatus = () => {
    if (pages.failed) return { summary: t('pages.failedHint'), ready: false }
    if (!pages.kept.length) return { summary: t('describe.pagesEmpty'), ready: false }
    if (!pages.changed) return { summary: t('describe.pagesIdle'), ready: false }
    return {
      summary: folder ? t('describe.pagesIn', folder) : t('describe.pages'),
      ready: !pages.saving,
    }
  }
  const editedBoxes = text.boxes.filter(text.isChanged)
  const overflow = Object.values(overflowByPage)
    .flat()
    .filter((id) => editedBoxes.some((one) => one.id === id))
  const badLetters = unwritable(editedBoxes.map((one) => one.text).join(''))
  const writeStatus = () => {
    if (text.failed) return { summary: t('pages.failedHint'), ready: false }
    if (!text.changed) return { summary: t('describe.pagesIdle'), ready: false }
    // Lo que el PDF no puede escribir saldría como "?": no se guarda hasta cambiarlo.
    if (badLetters.length) {
      return { summary: t('write.unwritable.summary', badLetters.join(' ')), ready: false }
    }
    // Cuántos cambios hay y en cuántas páginas: lo que se va a guardar, antes de guardarlo.
    const count =
      text.changedPages > 1
        ? t('write.changes.pages', { n: text.changes, p: text.changedPages })
        : text.changes === 1
          ? t('write.changes.one')
          : t('write.changes.many', text.changes)
    return {
      summary: `${count} ${folder ? t('describe.pagesIn', folder) : t('describe.pages')}`,
      ready: !text.saving,
    }
  }
  const seeingOriginal = showOriginal && text.changed

  // Buscar en todo el PDF: se busca un rato después de la última letra.
  const [findQuery, setFindQuery] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  // La página que se está leyendo para buscar; 0 mientras se espera a que termine de escribir.
  const [reading, setReading] = useState<number | null>(null)
  const searchLatest = useRef(text.search)
  searchLatest.current = text.search
  useEffect(() => {
    // Lo encontrado antes queda atenuado hasta que llega lo nuevo: la lista no salta.
    if (!findQuery.trim()) {
      setHits(null)
      setReading(null)
      return
    }
    setReading(0)
    let cancelled = false
    const timer = window.setTimeout(() => {
      searchLatest
        .current(
          findQuery,
          (page) => !cancelled && setReading(page),
          () => cancelled,
        )
        .then((found) => {
          if (cancelled || !found) return
          setReading(null)
          setHits(found)
        })
    }, 200)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [findQuery, texted?.path, text.total])
  const saveText = () => {
    if (overflow.length) setTight(overflow.length)
    else text.save()
  }
  // Revisar lleva al primer texto que no entra, en su página.
  const reviewTight = () => {
    setTight(0)
    const first = text.boxes.find((one) => overflow.includes(one.id))
    if (!first) return
    setShowOriginal(false)
    text.goTo(first.page)
    text.setSelected(first.id)
    // En la misma página el campo ya estaba elegido: el foco se lleva a mano.
    window.setTimeout(() =>
      document.querySelector<HTMLTextAreaElement>(`[data-box="${first.id}"]`)?.focus(),
    )
  }
  const toggleZoom = () => setZoom((current) => (current === 1 ? 'page' : 1))
  const zoomLabel = t('percent', scale)
  // El botón del porcentaje dice en qué ajuste está y a cuál pasa.
  const zoomHint =
    zoom === 'page'
      ? t('write.zoom.atPage')
      : zoom === 1
        ? t('write.zoom.atWidth')
        : t('write.zoomFit')
  // Los que no entran, en el orden en que se hicieron: "Ir al siguiente" los recorre.
  const tightBoxes = text.boxes.filter((one) => overflow.includes(one.id))
  /** Para lectores de pantalla: la página con un texto que no entra lo dice. */
  const tightOn = (page: number) => {
    const n = tightBoxes.filter((one) => one.page === page).length
    return n === 0 ? '' : n === 1 ? t('write.overflow.one') : t('write.overflow.many', n)
  }
  const nextTight = () => {
    const at = tightBoxes.findIndex((one) => one.id === text.selected)
    const next = tightBoxes[(at + 1) % tightBoxes.length]
    if (!next) return
    text.goTo(next.page)
    text.setSelected(next.id)
    window.setTimeout(() =>
      document.querySelector<HTMLTextAreaElement>(`[data-box="${next.id}"]`)?.focus(),
    )
  }
  const goToTyped = () => {
    const typed = Number(pageDraft)
    if (pageDraft && typed >= 1) text.goTo(Math.min(typed, text.total) - 1)
    setPageDraft(null)
  }
  const zoomBy = useCallback((step: 1 | -1) => {
    setZoom((current) => {
      const at = zooms.indexOf(current)
      return zooms[Math.min(zooms.length - 1, Math.max(0, at + step))]
    })
  }, [])
  const pagesResult = pages.result
    ? 'error' in pages.result
      ? t(`error.${pages.result.error}`)
      : t('result.savedAs', baseName(pages.result.path))
    : null
  const savedPdf = pages.result && 'path' in pages.result ? pages.result.path : null
  const textResult = text.result
    ? 'error' in text.result
      ? t(`error.${text.result.error}`)
      : t('result.savedAs', baseName(text.result.path))
    : null
  const savedText = text.result && 'path' in text.result ? text.result.path : null

  // Hay páginas giradas, sacadas o movidas, o texto cambiado, que todavía no son un PDF nuevo.
  const unsavedPages = pages.changed && !savedPdf && !pages.failed
  const unsavedText = text.changed && !savedText && !text.failed
  /** Hace `action` ya, o pregunta antes si con eso se pierden cambios sin guardar. Con
   * `only`, solo cuentan los cambios de ese PDF. */
  /** Con `only`, solo si se pierde lo de ese PDF; con `mode`, solo lo de ese modo. */
  const guard = (action: () => void, only?: string, mode?: 'pages' | 'write') => {
    const lost =
      mode !== 'write' && unsavedPages && (!only || only === edited?.path)
        ? 'pages'
        : mode !== 'pages' && unsavedText && (!only || only === texted?.path)
          ? 'write'
          : null
    if (lost) setPending({ action, closes: false, goal: lost })
    else action()
  }

  const clear = () =>
    guard(() => {
      queue.clear()
      setJoinName('')
      setFilter('all')
    })
  const replace = (paths: string[]) =>
    guard(() => {
      queue.replace(paths)
      setJoinName('')
      setFilter('all')
    })
  const remove = (path: string) => guard(() => queue.remove(path), path)
  const restore = () => {
    queue.restore()
    setFilter('all')
  }
  const dismiss = () => {
    queue.dismissNotice()
    setRefused(false)
  }

  // De Editar páginas se vuelve a lo que se estaba haciendo con la lista.
  const listGoal = useRef<Goal | null>(null)
  if (goal && !editing && !writing) listGoal.current = goal
  const backGoal =
    listGoal.current && goals.includes(listGoal.current)
      ? listGoal.current
      : goals.find((option) => option !== 'pages' && option !== 'write')

  // Cerrar la ventana también pierde lo que no se guardó: se pregunta igual.
  const unsavedLatest = useRef<'pages' | 'write' | null>(null)
  unsavedLatest.current = unsavedPages ? 'pages' : unsavedText ? 'write' : null
  useEffect(() => {
    const main = getCurrentWindow()
    const off = main.onCloseRequested((event) => {
      const lost = unsavedLatest.current
      if (!lost) return
      event.preventDefault()
      setPending({ action: () => main.destroy(), closes: true, goal: lost })
    })
    return () => {
      off.then((fn) => fn())
    }
  }, [])

  // El segundo paso de Editar páginas: de qué PDF, cómo se hace y lo que vale para todas.
  const pagesStep: ReactNode = (
    <div className="flex flex-col gap-3 px-2.5">
      {pdfs.length > 1 && pagesFile && (
        <Select
          label={t('field.file')}
          value={pagesFile.path}
          options={pdfs.map((file) => ({ value: file.path, label: file.name }))}
          onValueChange={(path) => guard(() => setPickedPdf(path), undefined, 'pages')}
        />
      )}
      <p className="m-0 text-[13px] text-pretty text-text-soft">{t('describe.pagesSame')}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={pages.undo} disabled={!pages.canUndo || pages.saving}>
          {t('action.undo')}
        </Button>
        <Button onClick={pages.redo} disabled={!pages.canRedo || pages.saving}>
          {t('action.redo')}
        </Button>
        <Button onClick={pages.turnAll} disabled={pages.saving || !pages.kept.length}>
          {t('pages.turnAll')}
        </Button>
        <Button onClick={pages.reset} disabled={!pages.changed || pages.saving}>
          {t('pages.reset')}
        </Button>
      </div>
    </div>
  )

  // El segundo paso de Editar texto: cómo se ve el texto elegido, o el próximo, y cómo
  // volver atrás.
  const box = text.boxes.find((one) => one.id === text.selected)
  const styled: BoxStyle = box ?? writeStyle
  // Lo que se elige sin un texto elegido vale para el próximo; con uno, también.
  const styleBox = (patch: Partial<BoxStyle>, onlyThis = false) => {
    if (box) text.update(box.id, patch)
    if (!onlyThis) setWriteStyle((style) => ({ ...style, ...patch }))
  }
  // Una línea del PDF conserva siempre su color entre las opciones.
  const original = box && box.replaces !== null ? text.text?.spans[box.replaces] : undefined
  const ink =
    original && sameColor(original.color, styled.color)
      ? 'original'
      : (inks.find((one) => sameColor(one.color, styled.color))?.key ??
        (original ? 'original' : 'black'))
  // La letra que se usa en lugar de la del PDF, si es otra.
  const swapped = original && !/arial|helvetica|times|courier|liberation/i.test(original.font)
  const sizeValue = Number((sizeDraft ?? '').replace(',', '.'))
  const sizeWrong =
    sizeDraft !== null && !(sizeValue >= sizeRange.min && sizeValue <= sizeRange.max)
  const typeSize = (value: string) => {
    setSizeDraft(value)
    const size = Number(value.replace(',', '.'))
    if (size >= sizeRange.min && size <= sizeRange.max) styleBox({ size })
  }
  // Al salir del campo, lo que quedó fuera de rango va al límite más cercano.
  const leaveSize = () => {
    if (sizeWrong && Number.isFinite(sizeValue) && sizeValue > 0) {
      styleBox({ size: Math.min(sizeRange.max, Math.max(sizeRange.min, sizeValue)) })
    }
    setSizeDraft(null)
  }
  const isOpen = (hit: Hit) => Boolean(box && box.page === hit.page && box.replaces === hit.index)
  const openHit = (hit: Hit | undefined) => {
    if (!hit) return
    setShowOriginal(false)
    text.replace(hit.index, hit.page)
  }
  const addText = () => {
    if (!text.text && !text.textFailed) return
    setShowOriginal(false)
    text.addFree(writeStyle, text.points, text.points / (text.ratio ?? 0.77))
  }
  const note = 'm-0 rounded-control border border-line-strong p-3 text-[13px] text-pretty text-text'
  const writeStep: ReactNode = (
    <div className="flex flex-col gap-3 px-2.5">
      {pdfs.length > 1 && textFile && (
        <Select
          label={t('field.file')}
          value={textFile.path}
          options={pdfs.map((file) => ({ value: file.path, label: file.name }))}
          onValueChange={(path) => guard(() => setPickedText(path), undefined, 'write')}
        />
      )}
      {!prefs.guideSeen && (
        <div role="note" className={cn(note, 'flex flex-col gap-2')}>
          <p className="m-0 font-semibold">{t('write.guide.title')}</p>
          <ol className="m-0 flex list-decimal flex-col gap-1 pl-5">
            <li>{t('write.guide.change')}</li>
            <li>{t('write.guide.add')}</li>
            <li>{t('write.guide.undo')}</li>
          </ol>
          <p className="m-0 text-text-soft">{t('write.legal')}</p>
          <Button
            className="self-start"
            onClick={() => onPrefs({ legalSeen: true, guideSeen: true })}
          >
            {t('write.legal.ok')}
          </Button>
        </div>
      )}
      {text.text?.signed && (
        <p role="note" className={note}>
          {t('write.signed')}
        </p>
      )}
      {/* Con la guía a la vista, la ayuda de siempre la repetiría. */}
      {(seeingOriginal || prefs.guideSeen || text.textFailed || text.text?.spans.length === 0) && (
        <p className="m-0 text-[13px] text-pretty text-text-soft">
          {seeingOriginal
            ? t('write.original.panel')
            : text.textFailed || text.text?.spans.length === 0
              ? t('write.noText')
              : t('describe.write')}
        </p>
      )}
      {(text.text?.turned ?? 0) > 0 && (
        <p role="note" className="m-0 text-[13px] text-pretty text-text-soft">
          {t('write.turned')}
        </p>
      )}
      <div className="flex flex-col gap-1">
        <TextField
          data-find
          type="search"
          icon={<Search />}
          label={t('write.find')}
          placeholder={t('write.find')}
          value={findQuery}
          disabled={seeingOriginal}
          onValueChange={setFindQuery}
          onKeyDown={(event) => {
            // Enter abre el siguiente; el foco queda acá para seguir recorriendo.
            if (event.key === 'Enter' && hits?.length) {
              event.preventDefault()
              const at = hits.findIndex(isOpen)
              openHit(hits[(at + 1) % hits.length])
            }
          }}
        />
        {findQuery.trim() !== '' && (
          // Una sola línea se anuncia; la lista se recorre con Tab.
          <p role="status" className="m-0 px-2 py-1 text-[13px] text-text-soft">
            {!hits || reading !== null
              ? reading
                ? t('write.find.busy', { n: reading, total: text.total })
                : t('write.find.wait')
              : hits.length === 0
                ? t('write.find.none')
                : hits.some(isOpen)
                  ? t('write.find.at', {
                      n: hits.findIndex(isOpen) + 1,
                      total: hits.length,
                    })
                  : hits.length === 1
                    ? t('write.find.one')
                    : t('write.find.many', hits.length)}
          </p>
        )}
        {hits && hits.length > 0 && findQuery.trim() !== '' && (
          <div
            aria-busy={reading !== null || undefined}
            className={cn('flex flex-col', reading !== null && 'opacity-60')}
          >
            <ul className="m-0 flex list-none flex-col p-0">
              {hits.slice(0, SHOWN_HITS).map((hit) => (
                <li key={`${hit.page}:${hit.index}`}>
                  <button
                    type="button"
                    aria-label={t('write.find.hit', { text: hit.text, page: hit.page + 1 })}
                    aria-current={isOpen(hit) || undefined}
                    onClick={() => openHit(hit)}
                    className="flex h-7 w-full items-center gap-2 rounded-control px-2 text-left text-[13px] hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus aria-[current=true]:bg-subtle"
                  >
                    <span className="w-12 shrink-0 text-text-muted tabular-nums">
                      {t('write.find.page', hit.page + 1)}
                    </span>
                    <span className="truncate text-text">{hit.text}</span>
                  </button>
                </li>
              ))}
            </ul>
            {hits.length > SHOWN_HITS && (
              <p className="m-0 px-2 py-1 text-[13px] text-text-muted">
                {t('write.find.more', hits.length - SHOWN_HITS)}
              </p>
            )}
          </div>
        )}
      </div>
      {tightBoxes.some((one) => one.id !== box?.id) && !seeingOriginal && (
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="m-0 text-[13px] text-pretty text-danger">
            {tightBoxes.length === 1
              ? t('write.overflow.one')
              : t('write.overflow.many', tightBoxes.length)}
          </p>
          <Button size="sm" onClick={nextTight}>
            {t(tightBoxes.length === 1 ? 'write.tight.go' : 'write.tight.next')}
          </Button>
        </div>
      )}
      {text.total > 1 && text.pageList.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-text-soft">{t('write.changedPages')}</span>
          <div className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-control bg-subtle p-0.5">
            {text.pageList.map((index) => (
              <button
                key={index}
                type="button"
                aria-label={t('write.goPage', index + 1)}
                aria-description={tightOn(index) || undefined}
                aria-current={index === text.page ? 'page' : undefined}
                // Como en los otros selectores; en rojo, la página con un texto que no entra.
                className={cn(
                  'h-7 min-w-9 rounded-[6px] px-2 text-[14px] tabular-nums transition-colors duration-100 hover:text-text focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none aria-[current=page]:bg-canvas aria-[current=page]:shadow-raised dark:aria-[current=page]:bg-text-muted/45',
                  tightBoxes.some((one) => one.page === index)
                    ? 'text-danger'
                    : 'text-text-soft aria-[current=page]:text-text',
                )}
                onClick={() => text.goTo(index)}
              >
                {index + 1}
              </button>
            ))}
          </div>
        </div>
      )}
      <fieldset disabled={seeingOriginal} className="contents">
        <section
          aria-labelledby="write-style"
          className="flex flex-col gap-3 border-t border-line pt-3"
        >
          <div className="flex flex-col gap-1">
            <h2 id="write-style" className="m-0 text-[14px] font-medium text-text">
              {t(box ? 'write.style.picked' : 'write.style.new')}
            </h2>
            {box && (
              <p className="m-0 text-[13px] text-pretty text-text-muted">
                {t(box.replaces === null ? 'write.keys.new' : 'write.keys.replace')}
              </p>
            )}
          </div>
          <div className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
            <span className="text-[13px] text-text-soft">{t('write.font')}</span>
            <Segmented<Family>
              label={t('write.font')}
              value={styled.family}
              options={families}
              onValueChange={(family) => styleBox({ family })}
            />
            {swapped && (
              <p className="col-start-2 m-0 -mt-1 text-[13px] text-pretty text-text-muted">
                {t('write.fontNote', original.font)}
              </p>
            )}
            <span className="text-[13px] text-text-soft">{t('write.weight')}</span>
            <Segmented<'regular' | 'bold'>
              label={t('write.weight')}
              value={styled.bold ? 'bold' : 'regular'}
              options={[
                { value: 'regular', label: t('write.regular') },
                { value: 'bold', label: t('write.bold') },
              ]}
              onValueChange={(weight) => styleBox({ bold: weight === 'bold' })}
            />
            <span className="text-[13px] text-text-soft">{t('write.size')}</span>
            <TextField
              label={t('write.size')}
              value={sizeDraft ?? (Math.round(styled.size * 10) / 10).toLocaleString(locale)}
              unit="pt"
              inputMode="decimal"
              maxLength={5}
              onValueChange={typeSize}
              onBlur={leaveSize}
              aria-invalid={sizeWrong || undefined}
            />
            {sizeWrong && (
              <p className="col-start-2 m-0 -mt-1 text-[13px] text-danger">
                {t('write.size.range', sizeRange)}
              </p>
            )}
            <span className="text-[13px] text-text-soft">{t('write.color')}</span>
            <Segmented<'original' | 'black' | 'blue' | 'red'>
              label={t('write.color')}
              value={ink}
              options={[
                ...(original
                  ? [{ value: 'original' as const, label: t('write.color.original') }]
                  : []),
                ...inks.map((one) => ({ value: one.key, label: t(`write.color.${one.key}`) })),
              ]}
              onValueChange={(key) => {
                // El color de una línea del PDF es solo suyo: el próximo texto no lo hereda.
                if (key === 'original') {
                  if (original) styleBox({ color: original.color }, true)
                  return
                }
                const chosen = inks.find((one) => one.key === key)?.color
                if (chosen) styleBox({ color: chosen })
              }}
            />
          </div>
          {box ? (
            <>
              {overflow.includes(box.id) && (
                <p role="status" className="m-0 text-[13px] text-pretty text-danger">
                  {t('write.overflow')}
                </p>
              )}
              {unwritable(box.text).length > 0 && (
                <p role="status" className="m-0 text-[13px] text-pretty text-danger">
                  {t('write.unwritable', unwritable(box.text).join(' '))}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                {box.replaces !== null && (
                  <Button onClick={() => text.update(box.id, { text: '' })} disabled={!box.text}>
                    {t('write.clearLine')}
                  </Button>
                )}
                <Button
                  className={box.replaces === null ? 'col-span-2' : undefined}
                  onClick={() => text.remove(box.id)}
                >
                  {t(box.replaces === null ? 'write.remove' : 'write.restore')}
                </Button>
              </div>
            </>
          ) : (
            <Button
              icon={<Plus className="size-4" />}
              onClick={addText}
              disabled={text.saving || (!text.text && !text.textFailed)}
            >
              {t('write.add')}
            </Button>
          )}
        </section>
      </fieldset>
      {prefs.guideSeen && (
        <p className="m-0 border-t border-line pt-3 text-[13px] text-pretty text-text-muted">
          {t('write.legal.short')}
        </p>
      )}
    </div>
  )

  // Lo que dejó la tarea: se puede ver en su carpeta o tomar como lista nueva.
  const outputs = [...new Set(files.flatMap((file) => file.outputPath ?? []))]
  const revealFirst = firstOutput ? () => reveal(firstOutput) : undefined
  const result = editing
    ? pagesResult
      ? {
          text: pagesResult,
          onReveal: savedPdf ? () => reveal(savedPdf) : undefined,
          onContinue: savedPdf ? () => replace([savedPdf]) : undefined,
          continueLabel: t('result.continue.one'),
        }
      : null
    : writing
      ? textResult
        ? {
            text: textResult,
            onReveal: savedText ? () => reveal(savedText) : undefined,
            onContinue: savedText ? () => replace([savedText]) : undefined,
            continueLabel: t('result.continue.one'),
          }
        : null
      : cancelled
        ? {
            text: t(firstOutput ? 'result.cancelledKept' : 'result.cancelled'),
            onReveal: revealFirst,
          }
        : hasResults
          ? {
              text: resultText(),
              onReveal: revealFirst,
              onContinue: outputs.length && !rest ? () => replace(outputs) : undefined,
            }
          : null

  const kept = pages.kept.length
  const pageCount =
    kept === pages.items.length
      ? t('pages.count', kept)
      : t('pages.countKept', { done: kept, total: pages.items.length })
  const picked = editing ? pages.selected.length : 0
  const ready = editing
    ? pagesStatus().ready
    : writing
      ? writeStatus().ready
      : goal !== null && canRun(goal, counts)
  // Las opciones recordadas ya son las de siempre: no hay nada que volver atrás.
  const canReset = !running && JSON.stringify(settings) !== JSON.stringify(defaultSettings)
  const firstJoined = shown.find((file) => touches('join', file.kind))

  const title = (
    <h1 className="m-0 shrink-0 text-[16px] leading-6 font-semibold text-text">
      {t(editing ? 'files.title.pages' : writing ? 'files.title.write' : 'files.title')}
    </h1>
  )
  // Con un nombre largo se corta el nombre, no la cuenta de páginas.
  const heading: ReactNode = over ? (
    t('drop.over')
  ) : picked ? (
    picked === 1 ? (
      t('pages.selected.one')
    ) : (
      t('pages.selected.many', picked)
    )
  ) : editing && pagesFile ? (
    <>
      {title}
      <span className="truncate">{pagesFile.name}</span>
      <span aria-hidden>·</span>
      <span className="shrink-0">{pageCount}</span>
    </>
  ) : writing && textFile ? (
    <>
      {title}
      <span className="truncate">{textFile.name}</span>
    </>
  ) : (
    <>
      {title}
      <span className="truncate">
        {t(shown.length === 1 ? 'count.files.one' : 'count.files.many', shown.length)} ·{' '}
        {formatBytes(total, locale)}
      </span>
    </>
  )

  const notices = [
    skipped.length === 1 && t('files.skipped.one', skipped[0]),
    skipped.length > 1 && t('files.skipped.many', { total: skipped.length, n: skipped[0] }),
    repeated.length === 1 && t('files.repeated.one', repeated[0]),
    repeated.length > 1 && t('files.repeated.many', repeated.length),
    refused && t('files.busy'),
  ].filter(Boolean)

  // Debajo de la hoja: en qué página se está y cuánto se acerca.
  const writeBar: ReactNode = (
    <>
      {text.total > 1 && (
        <>
          <Tooltip content={t('pages.previous')}>
            <IconButton
              label={t('pages.previous')}
              onClick={() => text.goTo(text.page - 1)}
              disabled={text.page === 0}
            >
              <ChevronLeft />
            </IconButton>
          </Tooltip>
          <label className="flex items-center gap-1.5">
            <span>{t('write.pageLabel')}</span>
            <input
              value={pageDraft ?? String(text.page + 1)}
              inputMode="numeric"
              maxLength={5}
              onChange={(event) => setPageDraft(event.target.value.replace(/\D/g, ''))}
              onFocus={(event) => event.currentTarget.select()}
              onBlur={goToTyped}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
              className="h-7 w-10 rounded-control border border-field bg-canvas text-center text-text outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
            />
            <span>{t('write.of', text.total)}</span>
          </label>
          <Tooltip content={t('pages.next')}>
            <IconButton
              label={t('pages.next')}
              onClick={() => text.goTo(text.page + 1)}
              disabled={text.page >= text.total - 1}
            >
              <ChevronRight />
            </IconButton>
          </Tooltip>
          <span aria-hidden className="mx-2 h-5 w-px bg-line" />
        </>
      )}
      <Tooltip content={t('write.zoomOut')}>
        <IconButton
          label={t('write.zoomOut')}
          onClick={() => zoomBy(-1)}
          disabled={zoom === zooms[0]}
        >
          <ZoomOut />
        </IconButton>
      </Tooltip>
      <Tooltip content={zoomHint}>
        <button
          type="button"
          onClick={toggleZoom}
          aria-label={`${zoomHint} (${zoomLabel})`}
          className="h-8 w-14 rounded-control text-center hover:bg-subtle hover:text-text"
        >
          {zoomLabel}
        </button>
      </Tooltip>
      <Tooltip content={t('write.zoomIn')}>
        <IconButton
          label={t('write.zoomIn')}
          onClick={() => zoomBy(1)}
          disabled={zoom === zooms[zooms.length - 1]}
        >
          <ZoomIn />
        </IconButton>
      </Tooltip>
    </>
  )

  // Desde la tabla abierta se convierte ya: el formato es lo único que había que elegir.
  const convertTable = (tableTo: TableTarget) => {
    if (!viewing || running) return
    forget()
    const next: Settings = { ...settings, tableTo }
    setSettings(next)
    // Lo demás puede ser de "Comprimir con Livi", que no pisa lo elegido antes.
    saveSettings({ ...loadSettings(), tableTo })
    setPickedGoal('convert')
    setRan('convert')
    setFilter('all')
    queue.run(stepsFor('convert', next, t, prefs.dest), new Set([viewing]))
    setViewing(null)
  }

  // Del visor a una herramienta, con ese PDF. Si había otro con cambios sin guardar,
  // se pregunta antes de dejarlo.
  const openTool = (next: Goal) => {
    const path = viewing
    setViewing(null)
    if (!path) return
    if (next === 'write') {
      const action = () => {
        setPickedText(path)
        setPickedGoal('write')
      }
      if (texted?.path === path) action()
      else guard(action, undefined, 'write')
    } else if (next === 'pages') {
      const action = () => {
        setPickedPdf(path)
        setPickedGoal('pages')
      }
      if (edited?.path === path) action()
      else guard(action, undefined, 'pages')
    } else pickGoal(next)
  }

  // Los atajos leen lo último de la pantalla sin volver a registrarse en cada cambio.
  const onKey = (event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : null
    const typing = Boolean(target?.closest('input, textarea, [contenteditable="true"]'))
    const shortcut = shortcutOf(event, typing)
    // El visor tiene sus propios atajos.
    if (!shortcut || welcome !== false || viewing) return
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
    switch (shortcut) {
      case 'add':
        event.preventDefault()
        if (!running) pick()
        break
      case 'paste':
        event.preventDefault()
        if (running) setRefused(true)
        else clipboardFiles().then((paths) => take(paths))
        break
      case 'region': {
        event.preventDefault()
        const next = target?.closest('[data-region="options"]')
          ? '[data-region="list"] button:not(:disabled), [data-region="list"] [tabindex="0"]'
          : '[data-region="options"] [role="radio"][aria-checked="true"]'
        document.querySelector<HTMLElement>(next)?.focus()
        break
      }
      case 'run':
        if (!ready || running || pages.saving || text.saving || (result && !rest)) return
        event.preventDefault()
        if (editing) pages.save()
        else if (writing) saveText()
        else run()
        break
      case 'selectAll':
        if (!editing) return
        event.preventDefault()
        pages.selectAll()
        break
      case 'remove':
        if (writing && seeingOriginal) return
        if (picked) pages.removeSelected()
        else if (writing && text.selected) text.remove(text.selected)
        break
      case 'undo':
        if (writing && seeingOriginal) return
        if (editing) pages.undo()
        else if (writing) text.undo()
        else if (queue.canRestore) restore()
        break
      case 'redo':
        if (writing && seeingOriginal) return
        if (editing) pages.redo()
        else if (writing) text.redo()
        break
      case 'unselect':
        // Esc también deja el original y vuelve a los cambios.
        if (writing && seeingOriginal) setShowOriginal(false)
        else if (picked) pages.unselect()
        else if (writing) text.unselect()
        break
      case 'print':
        // Imprimir es del visor: acá no se imprime la ventana.
        event.preventDefault()
        break
      case 'find':
        if (!writing) return
        event.preventDefault()
        setShowOriginal(false)
        document.querySelector<HTMLInputElement>('[data-find]')?.focus()
        break
      case 'zoomIn':
      case 'zoomOut':
      case 'zoomFit':
        if (!writing) return
        event.preventDefault()
        if (shortcut === 'zoomFit') toggleZoom()
        else zoomBy(shortcut === 'zoomIn' ? 1 : -1)
        break
      case 'previous':
      case 'next':
        if (!writing) return
        event.preventDefault()
        text.goTo(text.page + (shortcut === 'next' ? 1 : -1))
        break
    }
  }
  const keyLatest = useRef(onKey)
  keyLatest.current = onKey

  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyLatest.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  if (welcome === null) return <div className="h-full bg-canvas" />
  if (welcome) return <Welcome prefs={prefs} onPrefs={onPrefs} onDone={leaveWelcome} />
  if (viewing && isTable(viewing)) {
    return (
      <TableView
        key={viewing}
        path={viewing}
        name={baseName(viewing)}
        locale={locale}
        busy={running}
        onBack={() => setViewing(null)}
        onConvert={convertTable}
      />
    )
  }
  if (viewing) {
    return (
      <ReaderView
        key={viewing}
        path={viewing}
        name={files.find((file) => file.path === viewing)?.name ?? baseName(viewing)}
        onBack={() => setViewing(null)}
        onTool={openTool}
      />
    )
  }

  return (
    <>
      <AppLayout
        banner={
          updateVersion && (
            <UpdateBar version={updateVersion} onDismiss={() => setUpdateVersion(null)} />
          )
        }
        highlighted={over}
        header={
          files.length > 0 && (
            <>
              <span className="flex min-w-0 items-baseline gap-2 truncate text-[14px] text-text-soft tabular-nums">
                {heading}
              </span>
              {picked ? (
                <span className="flex shrink-0 gap-1">
                  <Button variant="ghost" onClick={pages.turnSelected}>
                    {t('pages.turn')}
                  </Button>
                  <Button variant="ghost" onClick={() => pages.removeSelected()}>
                    {t('pages.remove')}
                  </Button>
                  <Button variant="ghost" onClick={() => pages.removeSelected(true)}>
                    {t('pages.keepSelected')}
                  </Button>
                  <Button variant="ghost" onClick={pages.unselect}>
                    {t('pages.unselect')}
                  </Button>
                </span>
              ) : writing ? (
                <span className="flex shrink-0 items-center gap-1 text-[14px] text-text-soft tabular-nums">
                  <Button
                    variant="ghost"
                    icon={<Eye className="size-4" />}
                    aria-pressed={seeingOriginal}
                    disabled={!text.changed}
                    onClick={() => {
                      if (!seeingOriginal) text.unselect()
                      setShowOriginal(!seeingOriginal)
                    }}
                    className="aria-pressed:bg-subtle aria-pressed:text-text"
                  >
                    {t('write.original.short')}
                  </Button>
                  <Tooltip content={`${t('action.undo')} (Ctrl + Z)`} side="bottom">
                    <IconButton
                      label={t('action.undo')}
                      onClick={text.undo}
                      disabled={!text.canUndo || text.saving || seeingOriginal}
                    >
                      <Undo2 />
                    </IconButton>
                  </Tooltip>
                  <Tooltip content={`${t('action.redo')} (Ctrl + Y)`} side="bottom">
                    <IconButton
                      label={t('action.redo')}
                      onClick={text.redo}
                      disabled={!text.canRedo || text.saving || seeingOriginal}
                    >
                      <Redo2 />
                    </IconButton>
                  </Tooltip>
                  <span aria-hidden className="mx-1 h-5 w-px bg-line" />
                  {backGoal && (
                    <Button
                      variant="ghost"
                      icon={<ArrowLeft className="size-4" />}
                      onClick={() => pickGoal(backGoal)}
                      disabled={text.saving}
                    >
                      {t('pages.back')}
                    </Button>
                  )}
                </span>
              ) : editing ? (
                backGoal && (
                  <Button
                    variant="ghost"
                    icon={<ArrowLeft className="size-4" />}
                    onClick={() => pickGoal(backGoal)}
                    disabled={pages.saving}
                  >
                    {t('pages.back')}
                  </Button>
                )
              ) : (
                <span className="flex shrink-0 gap-1">
                  <Button variant="ghost" onClick={clear} disabled={running}>
                    {t('files.clear')}
                  </Button>
                  <Button icon={<Plus className="size-4" />} onClick={pick} disabled={running}>
                    {t('files.add')}
                  </Button>
                </span>
              )}
            </>
          )
        }
        notice={
          <>
            {goal && !editing && kinds.filter((kind) => touches(goal, kind)).length > 1 && (
              <div className="flex shrink-0 items-center gap-3 border-b border-line px-5 py-2">
                <span className="shrink-0 text-[13px] text-text-soft">{t('filter.label')}</span>
                <div className="w-fit max-w-full min-w-0">
                  <Segmented<FileKind | 'all'>
                    label={t('filter.label')}
                    value={scope}
                    disabled={running}
                    options={[
                      { value: 'all', label: t('filter.all', files.length) },
                      ...kinds.map((kind) => ({
                        value: kind,
                        label: t(`filter.${kind}`, allOf(kind)),
                        disabled: !touches(goal, kind),
                      })),
                    ]}
                    onValueChange={pickFilter}
                  />
                </div>
              </div>
            )}
            {(notices.length > 0 || queue.canRestore) && (
              <div
                role="status"
                className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-sidebar py-1 pr-3 pl-5"
              >
                <p className="m-0 min-w-0 text-[14px] text-pretty text-text">
                  {[queue.canRestore && t('files.cleared'), ...notices].filter(Boolean).join(' ')}
                </p>
                <span className="flex shrink-0 items-center gap-1">
                  {queue.canRestore && (
                    <Button variant="ghost" onClick={restore}>
                      {t('action.undo')}
                    </Button>
                  )}
                  <IconButton label={t('files.dismiss')} onClick={dismiss}>
                    <X />
                  </IconButton>
                </span>
              </div>
            )}
          </>
        }
        panel={
          goal ? (
            <GoalPanel
              goals={goals}
              goal={goal}
              counts={counts}
              rest={rest ? countsBy(left) : undefined}
              settings={settings}
              folder={folder}
              join={{
                name: joinName,
                fallback: firstJoined ? `${stem(firstJoined.name)}-${t('name.join')}` : '',
                onName: changeJoinName,
              }}
              running={editing ? pages.saving : writing ? text.saving : running}
              progress={progress}
              pages={
                editing
                  ? { ...pagesStatus(), step: pagesStep }
                  : writing
                    ? { ...writeStatus(), step: writeStep }
                    : undefined
              }
              result={result}
              onGoal={pickGoal}
              onSettings={changeSettings}
              onRun={editing ? pages.save : writing ? saveText : run}
              onCancel={queue.cancel}
            />
          ) : (
            <EmptyQueue />
          )
        }
        footer={{
          brand: <Logo />,
          links: (
            <>
              <SettingsDialog
                prefs={prefs}
                privacyUrl={`${PRIVACY}${lang === 'es' ? 'PRIVACY.es.md' : 'PRIVACY.md'}`}
                onPrefs={onPrefs}
                onWelcome={() => setWelcome(true)}
                onResetChoices={canReset ? () => changeSettings(defaultSettings) : undefined}
              />
              <HelpDialog />
            </>
          ),
          credit: <Credit />,
        }}
      >
        {files.length === 0 ? (
          <DropZone over={over} disabled={running} onPick={pick} />
        ) : editing && pages.failed ? (
          <p className="m-0 flex h-full items-center justify-center px-8 text-center text-[14px] text-pretty text-text-soft">
            {t('pages.failed')}
          </p>
        ) : writing && text.failed ? (
          <p className="m-0 flex h-full items-center justify-center px-8 text-center text-[14px] text-pretty text-text-soft">
            {t('pages.failed')}
          </p>
        ) : writing ? (
          <TextCanvas
            key={`${texted?.path}:${text.page}`}
            text={text.text}
            ratio={text.ratio}
            points={text.points}
            textFailed={text.textFailed}
            image={text.image}
            boxes={text.boxes
              .filter((one) => one.page === text.page)
              .map((one) => ({ ...one, changed: text.isChanged(one) }))}
            selected={text.selected}
            newSize={writeStyle.size}
            onSelect={text.setSelected}
            onAdd={(x, y) => text.addAt(x, y, writeStyle)}
            onReplace={text.replace}
            // De a palabras: Deshacer saca la última, no todo lo escrito de una vez.
            onText={(id, value) =>
              text.update(id, { text: value }, `text:${id}:${value.split(/\s+/).length}`)
            }
            onMove={(id, x, y) => text.update(id, { x, y }, `move:${id}`)}
            zoom={zoom}
            original={seeingOriginal}
            onZoom={zoomBy}
            onUndo={text.undo}
            onRedo={text.redo}
            onOverflow={(ids) => setOverflowByPage((all) => ({ ...all, [text.page]: ids }))}
            onScale={setScale}
            bar={writeBar}
            onUnselect={text.unselect}
          />
        ) : editing ? (
          <PageGrid
            items={pages.items}
            sizes={pages.sizes}
            thumbs={pages.thumbs}
            selected={pages.selected}
            onSelect={pages.select}
            onNeed={pages.need}
            loadLarge={pages.loadLarge}
            onItems={pages.move}
            onTurn={pages.turn}
            onToggle={pages.toggle}
          />
        ) : (
          <>
            <FileList
              files={shown}
              locale={locale}
              locked={running}
              active={(kind) => goal !== null && touches(goal, kind)}
              plan={(file) =>
                // Lo que salió de una tarea no se vuelve a hacer: no lleva plan.
                made.has(file.path)
                  ? undefined
                  : // Lo que se haga con este PDF no lleva lo que todavía no se guardó.
                    (unsavedPages && file.path === edited?.path) ||
                      (unsavedText && file.path === texted?.path)
                    ? t('plan.unsaved')
                    : goal && (ready || !touches(goal, file.kind))
                      ? (rowPlan(goal, file.kind, file.name, settings, t) ?? undefined)
                      : undefined
              }
              numbered={goal === 'join'}
              onMove={queue.move}
              onReveal={reveal}
              onView={setViewing}
              onRetry={goal && goal !== 'join' ? retry : undefined}
              onRemove={remove}
            />
            {!running && (
              <p className="m-0 px-5 py-4 text-[13px] text-text-muted">{t('files.dropMore')}</p>
            )}
          </>
        )}
      </AppLayout>
      <TightDialog
        count={tight}
        onReview={reviewTight}
        onSave={() => {
          setTight(0)
          text.save()
        }}
      />
      <DiscardDialog
        name={pending ? ((pending.goal === 'pages' ? edited : texted)?.name ?? '') : null}
        closes={pending?.closes}
        kind={pending?.goal}
        onKeep={() => {
          const back = pending?.goal
          setPending(null)
          if (back) setPickedGoal(back)
        }}
        onDiscard={() => {
          const action = pending?.action
          setPending(null)
          action?.()
        }}
      />
    </>
  )
}
