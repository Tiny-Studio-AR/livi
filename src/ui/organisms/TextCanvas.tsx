import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { GripHorizontal } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import type { Family, PageText, Rgb, Span } from '@/lib/preview'
import { Spinner, Tooltip } from '@/ui/atoms'

/** Las fuentes de Windows que miden igual que las del PDF (Helvetica, Times, Courier). */
const fonts: Record<Family, string> = {
  sans: 'Arial, "Liberation Sans", Helvetica, sans-serif',
  serif: '"Times New Roman", "Liberation Serif", Times, serif',
  mono: '"Courier New", "Liberation Mono", Courier, monospace',
}

/** Dónde cae la línea de base dentro de un renglón de 1,2 cuerpos, en cuerpos. Sale de
 * las medidas de cada fuente: así lo que se ve acá cae donde queda en el PDF. */
const baseline: Record<Family, number> = { sans: 0.9465, serif: 0.9375, mono: 0.8665 }

/** La página es siempre papel blanco, también con el tema oscuro: sus marcas van en gris
 * sobre blanco y el verde queda para lo elegido. */
const paperLine = 'rgb(0 0 0 / 0.22)'
const paperHover = 'rgb(0 0 0 / 0.55)'

const css = ([r, g, b]: Rgb) =>
  `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`

export type CanvasBox = {
  id: string
  x: number
  y: number
  size: number
  text: string
  family: Family
  bold: boolean
  color: Rgb
  replaces: number | null
  /** Cambia algo del PDF: se marca para poder revisarlo antes de guardar. */
  changed: boolean
}

type TextCanvasProps = {
  text: PageText | null
  /** Ancho sobre alto de la página como se ve. */
  ratio: number | null
  /** Ancho de la página en puntos del PDF. */
  points: number
  /** Falló la lectura del texto: igual se puede escribir encima. */
  textFailed: boolean
  image?: string
  /** Los textos de esta página. */
  boxes: CanvasBox[]
  selected: string | null
  /** 1 es el ancho de la ventana; más, la página se acerca. `page`: la hoja entera a la vista. */
  zoom: number | 'page'
  /** La página como era, sin los cambios ni los recuadros. */
  original: boolean
  /** El tamaño de un texto nuevo, para ponerlo bien donde se hizo clic. */
  newSize: number
  onZoom: (step: 1 | -1) => void
  onSelect: (id: string) => void
  onAdd: (x: number, y: number) => void
  onReplace: (index: number) => void
  onText: (id: string, text: string) => void
  onMove: (id: string, x: number, y: number) => void
  onUnselect: () => void
  onUndo: () => void
  onRedo: () => void
  /** Los textos que no entran en su lugar: pisan el tramo de al lado o salen de la hoja. */
  onOverflow: (ids: string[]) => void
  /** Cuánto mide la hoja en pantalla contra su tamaño real, en por ciento. */
  onScale: (percent: number) => void
  /** Lo que va debajo de la hoja: páginas y zoom. */
  bar?: ReactNode
}

/** El color de fondo alrededor de un tramo, para tapar el texto viejo en la vista con el
 * mismo color de la hoja. Se elige el más claro de tres puntos: el texto suele ser más
 * oscuro que el papel. */
const useBackground = (image: string | undefined, width: number) => {
  const [canvas, setCanvas] = useState<CanvasRenderingContext2D | null>(null)
  useEffect(() => {
    setCanvas(null)
    if (!image) return
    const img = new Image()
    let cancelled = false
    img.onload = () => {
      if (cancelled) return
      const board = document.createElement('canvas')
      board.width = img.naturalWidth
      board.height = img.naturalHeight
      const context = board.getContext('2d', { willReadFrequently: true })
      if (!context) return
      context.drawImage(img, 0, 0)
      setCanvas(context)
    }
    img.src = image
    return () => {
      cancelled = true
    }
  }, [image])

  return (span: Span): string => {
    if (!canvas || !width) return '#fff'
    const scale = canvas.canvas.width / width
    const points = [
      [span.x - 2, span.y - span.size * 0.35],
      [span.x + span.width + 2, span.y - span.size * 0.35],
      [span.x + span.width / 2, span.y - span.size * 1.05],
    ]
    let best: number[] = [255, 255, 255]
    let light = -1
    for (const [x, y] of points) {
      const px = Math.round(x * scale)
      const py = Math.round(y * scale)
      if (px < 0 || py < 0 || px >= canvas.canvas.width || py >= canvas.canvas.height) continue
      const [r, g, b] = canvas.getImageData(px, py, 1, 1).data
      const value = r * 0.3 + g * 0.59 + b * 0.11
      if (value > light) {
        light = value
        best = [r, g, b]
      }
    }
    return `rgb(${best[0]} ${best[1]} ${best[2]})`
  }
}

/** Si los renglones de más de un texto bajan sobre otro tramo de la página. */
const fallsOnto = (box: CanvasBox, width: number, spans: Span[]) => {
  const rows = box.text.split('\n').length
  if (rows < 2) return false
  const bottom = box.y + (rows - 1) * box.size * 1.2 + box.size * 0.25
  return spans.some(
    (span, index) =>
      index !== box.replaces &&
      span.y > box.y + box.size * 0.5 &&
      span.y - span.size * 0.8 < bottom &&
      span.x < box.x + width &&
      span.x + span.width > box.x,
  )
}

/** Hasta dónde puede llegar un texto sin pisar otro tramo del mismo renglón ni salir de
 * la hoja, en puntos desde su comienzo. */
const roomFor = (box: CanvasBox, spans: Span[], points: number) => {
  const next = spans
    .filter(
      (span, index) =>
        index !== box.replaces &&
        Math.abs(span.y - box.y) < Math.max(span.size, box.size) * 0.6 &&
        span.x > box.x + 1,
    )
    .reduce((nearest, span) => Math.min(nearest, span.x), points)
  return next - box.x - 2
}

type BoxProps = {
  box: CanvasBox
  active: boolean
  overflow: boolean
  label: string
  at: (points: number) => string
  /** Cuántos puntos de la página entran en un píxel de la pantalla. */
  pointsPerPixel: () => number
  /** El ancho del texto en puntos, cada vez que se dibuja. */
  onWidth: (points: number) => void
  onSelect: () => void
  onText: (text: string) => void
  onMove: (x: number, y: number) => void
  onUnselect: () => void
  onUndo: () => void
  onRedo: () => void
}

/** Alto mínimo de lo que se puede tocar, en píxeles. */
const TARGET = 24

const Box = ({
  box,
  active,
  overflow,
  label,
  at,
  pointsPerPixel,
  onWidth,
  onSelect,
  onText,
  onMove,
  onUnselect,
  onUndo,
  onRedo,
}: BoxProps) => {
  const t = useT()
  const field = useRef<HTMLTextAreaElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)

  useEffect(() => {
    const element = field.current
    // Desde la búsqueda, el foco se queda en el campo para pasar al siguiente con Enter.
    const searching = document.activeElement?.hasAttribute('data-find')
    if (!active || !element || document.activeElement === element || searching) return
    element.focus()
    element.setSelectionRange(element.value.length, element.value.length)
  }, [active])

  useLayoutEffect(() => {
    const element = field.current
    if (element) onWidth(element.offsetWidth * pointsPerPixel())
  })

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, left: box.x, top: box.y }
  }
  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const start = drag.current
    if (!start) return
    const scale = pointsPerPixel()
    onMove(
      start.left + (event.clientX - start.x) * scale,
      start.top + (event.clientY - start.y) * scale,
    )
  }
  // Con el asa en foco, las flechas mueven de a un punto; con Mayús, de a diez.
  const nudge = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? 10 : 1
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    onMove(box.x + move[0], box.y + move[1])
  }

  const outline = overflow
    ? 'outline-2 outline-danger'
    : active
      ? 'outline-2 outline-focus'
      : box.changed
        ? 'outline-1 outline-dashed'
        : 'outline-0 hover:outline-1'
  return (
    <div
      className="absolute"
      style={{
        left: at(box.x),
        top: at(box.y - baseline[box.family] * box.size),
        fontSize: at(box.size),
      }}
    >
      {active && (
        <Tooltip content={t('write.move.hint')} side="top">
          <button
            type="button"
            aria-label={t('write.move.hint')}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={nudge}
            // Arriba a la izquierda: al costado tapaba la columna de al lado en las tablas.
            className="absolute bottom-full left-0 mb-1 flex h-4 w-6 cursor-move touch-none items-center justify-center rounded-[4px] border border-line bg-canvas text-text-soft shadow-raised before:absolute before:-inset-x-0 before:-inset-y-1 hover:text-text [&_svg]:size-3.5"
          >
            <GripHorizontal />
          </button>
        </Tooltip>
      )}
      <textarea
        ref={field}
        data-box={box.id}
        value={box.text}
        rows={1}
        spellCheck={false}
        aria-label={label}
        aria-invalid={overflow || undefined}
        onChange={(event) => onText(event.target.value)}
        onFocus={onSelect}
        onKeyDown={(event) => {
          // Deshacer adentro del campo usa el mismo historial que afuera, de a palabras.
          const key = event.key.toLowerCase()
          if (event.ctrlKey && !event.altKey && (key === 'z' || key === 'y')) {
            event.preventDefault()
            if (key === 'y' || event.shiftKey) onRedo()
            else onUndo()
            return
          }
          if (event.key !== 'Escape') return
          event.stopPropagation()
          event.currentTarget.blur()
          onUnselect()
        }}
        className={cn(
          // Elegido, lleva fondo de papel: lo que escribe se lee aunque pise algo.
          'm-0 block min-w-[0.6em] resize-none overflow-hidden border-0 p-0 whitespace-pre outline-offset-2 select-text [field-sizing:content] focus-visible:outline-2',
          active ? 'bg-white' : 'bg-transparent',
          outline,
        )}
        style={{
          fontFamily: fonts[box.family],
          fontWeight: box.bold ? 700 : 400,
          color: css(box.color),
          lineHeight: 1.2,
          fontSize: 'inherit',
          outlineColor: overflow || active ? undefined : box.changed ? paperLine : paperHover,
        }}
      />
    </div>
  )
}

/** Una página para cambiar su texto o escribir encima: clic en un texto lo cambia, clic
 * en un lugar vacío empieza uno nuevo. */
export const TextCanvas = ({
  text,
  ratio,
  points,
  textFailed,
  image,
  boxes,
  selected,
  zoom,
  original,
  newSize,
  onZoom,
  onSelect,
  onAdd,
  onReplace,
  onText,
  onMove,
  onUnselect,
  onUndo,
  onRedo,
  onOverflow,
  onScale,
  bar,
}: TextCanvasProps) => {
  const t = useT()
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const background = useBackground(image, points)
  const widths = useRef(new Map<string, number>())
  const [over, setOver] = useState<string[]>([])
  const [sheetWidth, setSheetWidth] = useState(0)
  const spans = useMemo(() => text?.spans ?? [], [text])
  // Qué punto de la hoja tiene que quedar quieto al acercar: el del mouse, o el centro.
  const anchor = useRef<{ fx: number; fy: number; cx: number; cy: number } | null>(null)
  const center = useRef<{ fx: number; fy: number } | null>(null)
  const zoomed = useRef(zoom)

  useEffect(() => {
    if (!sheet) return
    const observer = new ResizeObserver(() => setSheetWidth(sheet.clientWidth))
    observer.observe(sheet)
    return () => observer.disconnect()
  }, [sheet])

  // Una pulgada son 72 puntos en el PDF y 96 píxeles en la pantalla.
  useEffect(() => {
    if (sheetWidth) onScale(Math.round((sheetWidth / ((points * 96) / 72)) * 100))
  }, [sheetWidth, points, onScale])

  // Ctrl + rueda acerca y aleja sobre lo que está bajo el mouse; la rueda sola desplaza.
  useEffect(() => {
    const element = scroller.current
    if (!element) return
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return
      event.preventDefault()
      if (sheet) {
        const rect = sheet.getBoundingClientRect()
        anchor.current = {
          fx: (event.clientX - rect.left) / rect.width,
          fy: (event.clientY - rect.top) / rect.height,
          cx: event.clientX,
          cy: event.clientY,
        }
      }
      onZoom(event.deltaY < 0 ? 1 : -1)
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [onZoom, sheet])

  // Con otro zoom, el punto elegido vuelve a quedar donde estaba en la pantalla.
  useLayoutEffect(() => {
    if (zoomed.current === zoom) return
    zoomed.current = zoom
    const box = scroller.current
    if (!box || !sheet) return
    const view = box.getBoundingClientRect()
    const kept = center.current
    const point =
      anchor.current ??
      (kept && {
        ...kept,
        cx: view.left + view.width / 2,
        cy: view.top + view.height / 2,
      })
    anchor.current = null
    if (!point) return
    const rect = sheet.getBoundingClientRect()
    box.scrollLeft += rect.left + point.fx * rect.width - point.cx
    box.scrollTop += rect.top + point.fy * rect.height - point.cy
  }, [zoom, sheet])

  const remember = () => {
    const box = scroller.current
    if (!box || !sheet) return
    const view = box.getBoundingClientRect()
    const rect = sheet.getBoundingClientRect()
    center.current = {
      fx: (view.left + view.width / 2 - rect.left) / rect.width,
      fy: (view.top + view.height / 2 - rect.top) / rect.height,
    }
  }
  useLayoutEffect(remember)

  // Un renglón chico sin zoom es un blanco de pocos píxeles: lo que se toca crece hasta 24,
  // sin pisar el lugar de los renglones de arriba y de abajo.
  const reach = useMemo(() => {
    if (!sheetWidth) return []
    const need = (TARGET * points) / sheetWidth
    const areas = spans.map((span) => ({
      top: span.y - span.size * 0.95,
      bottom: span.y + span.size * 0.3,
      left: span.x - 1,
      right: span.x + span.width + 1,
    }))
    return areas.map((area, index) => {
      const short = need - (area.bottom - area.top)
      if (short <= 0) return [0, 0]
      let above = Infinity
      let below = Infinity
      areas.forEach((other, at) => {
        if (at === index || other.right <= area.left || other.left >= area.right) return
        if (other.bottom <= area.top) above = Math.min(above, area.top - other.bottom)
        else if (other.top >= area.bottom) below = Math.min(below, other.top - area.bottom)
      })
      return [Math.min(short / 2, above / 2), Math.min(short / 2, below / 2)]
    })
  }, [spans, points, sheetWidth])

  // Después de cada dibujo se mira qué textos no entran; se avisa solo si cambió.
  useEffect(() => {
    const next = boxes
      .filter(
        (box) =>
          box.text.trim() !== '' &&
          ((widths.current.get(box.id) ?? 0) > roomFor(box, spans, points) ||
            fallsOnto(box, widths.current.get(box.id) ?? 0, spans)),
      )
      .map((box) => box.id)
    if (next.join(',') === over.join(',')) return
    setOver(next)
    onOverflow(next)
  })

  const footer = bar && (
    <div className="flex h-11 shrink-0 items-center justify-center gap-1 border-t border-line bg-canvas px-3 text-[14px] text-text-soft tabular-nums">
      {bar}
    </div>
  )
  if ((!text && !textFailed) || !ratio) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <Spinner />
        </div>
        {footer}
      </div>
    )
  }
  const at = (value: number) => `${(value / points) * 100}cqw`
  const pointsPerPixel = () => points / (sheet?.clientWidth || points)

  const replaced = new Map(
    boxes.filter((box) => box.replaces !== null).map((box) => [box.replaces as number, box]),
  )

  // Un clic en lo vacío termina el texto que se estaba escribiendo; sin nada elegido,
  // empieza uno nuevo ahí.
  const press = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement
    if (target.closest('textarea, button')) return
    event.preventDefault()
    if (selected) {
      ;(document.activeElement as HTMLElement | null)?.blur()
      onUnselect()
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const scale = points / rect.width
    const x = (event.clientX - rect.left) * scale
    const y = (event.clientY - rect.top) * scale + newSize * 0.35
    onAdd(x, y)
  }

  return (
    <div className="flex h-full flex-col">
      {original && (
        <p
          role="status"
          className="m-0 shrink-0 border-b border-line bg-sidebar px-5 py-2 text-[13px] text-text"
        >
          {t('write.original.note')}
        </p>
      )}
      <div
        ref={scroller}
        onScroll={remember}
        className="min-h-0 flex-1 overflow-auto bg-subtle px-6 py-8 [container-type:size]"
      >
        <div
          ref={setSheet}
          role="group"
          aria-label={t('write.page')}
          onPointerDown={original ? undefined : press}
          className={cn(
            'group/sheet relative mx-auto bg-white shadow-raised [container-type:inline-size]',
            !original && 'cursor-crosshair',
          )}
          style={{
            aspectRatio: ratio,
            width:
              zoom === 'page'
                ? `min(100%, 60rem, calc(100cqh * ${ratio}))`
                : zoom === 1
                  ? 'min(100%, 60rem)'
                  : `${60 * zoom}rem`,
          }}
        >
          {image ? (
            <img src={image} alt="" draggable={false} className="block size-full" />
          ) : (
            <div className="flex size-full items-center justify-center">
              <Spinner />
            </div>
          )}
          {!original &&
            spans.map((span, index) => {
              const box = replaced.get(index)
              const top = at(span.y - span.size * 0.95)
              const height = at(span.size * 1.25)
              if (box) {
                // Lo que se cambia se tapa en la vista; en el PDF nuevo se borra.
                return (
                  <div
                    key={index}
                    aria-hidden
                    className="pointer-events-none absolute"
                    style={{
                      left: at(span.x - 1),
                      top,
                      width: at(span.width + 2),
                      height,
                      background: background(span),
                    }}
                  />
                )
              }
              // Con el mouse sobre la hoja se marca todo lo que se puede cambiar.
              return (
                <button
                  key={index}
                  type="button"
                  aria-label={t('write.change', span.text)}
                  onClick={() => onReplace(index)}
                  // Sin nada elegido se marca todo lo que se puede cambiar; escribiendo, solo lo
                  // que está bajo el mouse, para que la hoja no se llene de recuadros.
                  className={cn(
                    'absolute cursor-text rounded-[2px] border-0 bg-transparent p-0 outline-offset-1 before:absolute before:inset-x-0 before:top-[calc(var(--up)*-1)] before:bottom-[calc(var(--down)*-1)] hover:outline-1 hover:outline-solid focus-visible:outline-2 focus-visible:outline-solid',
                    !selected && 'group-hover/sheet:outline-1 group-hover/sheet:outline-dashed',
                  )}
                  style={
                    {
                      left: at(span.x - 1),
                      top,
                      width: at(span.width + 2),
                      height,
                      outlineColor: paperLine,
                      '--up': at(reach[index]?.[0] ?? 0),
                      '--down': at(reach[index]?.[1] ?? 0),
                    } as CSSProperties
                  }
                  onMouseEnter={(event) => (event.currentTarget.style.outlineColor = paperHover)}
                  onMouseLeave={(event) => (event.currentTarget.style.outlineColor = paperLine)}
                  onFocus={(event) =>
                    (event.currentTarget.style.outlineColor = 'var(--color-focus)')
                  }
                  onBlur={(event) => (event.currentTarget.style.outlineColor = paperLine)}
                />
              )
            })}
          {!original &&
            boxes.map((box) => {
              const replaced = box.replaces !== null ? spans[box.replaces]?.text : undefined
              return (
                <Box
                  key={box.id}
                  box={box}
                  active={box.id === selected}
                  overflow={over.includes(box.id)}
                  label={
                    replaced !== undefined
                      ? t('write.field.replace', replaced)
                      : t('write.field.new')
                  }
                  at={at}
                  pointsPerPixel={pointsPerPixel}
                  onWidth={(width) => widths.current.set(box.id, width)}
                  onSelect={() => onSelect(box.id)}
                  onText={(value) => onText(box.id, value)}
                  onMove={(x, y) => onMove(box.id, x, y)}
                  onUnselect={onUnselect}
                  onUndo={onUndo}
                  onRedo={onRedo}
                />
              )
            })}
        </div>
      </div>
      {footer}
    </div>
  )
}
