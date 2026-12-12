import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Move, Trash2, Undo2 } from 'lucide-react'
import { useT } from '@/lib/i18n'
import type { Family, PageText, Rgb, Span } from '@/lib/preview'
import { IconButton, Spinner, Tooltip } from '@/ui/atoms'

/** Las fuentes de Windows que miden igual que las del PDF (Helvetica, Times, Courier). */
const fonts: Record<Family, string> = {
  sans: 'Arial, "Liberation Sans", Helvetica, sans-serif',
  serif: '"Times New Roman", "Liberation Serif", Times, serif',
  mono: '"Courier New", "Liberation Mono", Courier, monospace',
}

/** Dónde cae la línea de base dentro de un renglón de 1,2 cuerpos, en cuerpos. Sale de
 * las medidas de cada fuente: así lo que se ve acá cae donde queda en el PDF. */
const baseline: Record<Family, number> = { sans: 0.9465, serif: 0.9375, mono: 0.8665 }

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
  /** El tamaño de un texto nuevo, para ponerlo bien donde se hizo clic. */
  newSize: number
  onSelect: (id: string) => void
  onAdd: (x: number, y: number) => void
  onReplace: (index: number) => void
  onText: (id: string, text: string) => void
  onMove: (id: string, x: number, y: number) => void
  /** Saca el texto nuevo o devuelve el tramo a como estaba. */
  onRemove: (id: string) => void
  onUnselect: () => void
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

type BoxProps = {
  box: CanvasBox
  active: boolean
  at: (points: number) => string
  /** Cuántos puntos de la página entran en un píxel de la pantalla. */
  pointsPerPixel: () => number
  onSelect: () => void
  onText: (text: string) => void
  onMove: (x: number, y: number) => void
  onRemove: () => void
  onUnselect: () => void
}

const Box = ({
  box,
  active,
  at,
  pointsPerPixel,
  onSelect,
  onText,
  onMove,
  onRemove,
  onUnselect,
}: BoxProps) => {
  const t = useT()
  const field = useRef<HTMLTextAreaElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)

  useEffect(() => {
    const element = field.current
    if (!active || !element || document.activeElement === element) return
    element.focus()
    element.setSelectionRange(element.value.length, element.value.length)
  }, [active])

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

  const removeLabel = box.replaces === null ? t('write.remove') : t('write.restore')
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
        <div className="absolute bottom-full left-0 mb-1.5 flex gap-0.5 rounded-control border border-line bg-canvas p-0.5 text-[14px] shadow-raised">
          <Tooltip content={t('write.move')} side="top">
            <IconButton
              label={t('write.move')}
              className="cursor-move touch-none"
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            >
              <Move />
            </IconButton>
          </Tooltip>
          <Tooltip content={removeLabel} side="top">
            <IconButton label={removeLabel} onClick={onRemove}>
              {box.replaces === null ? <Trash2 /> : <Undo2 />}
            </IconButton>
          </Tooltip>
        </div>
      )}
      <textarea
        ref={field}
        value={box.text}
        rows={1}
        spellCheck={false}
        aria-label={t('write.field')}
        onChange={(event) => onText(event.target.value)}
        onFocus={onSelect}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          event.currentTarget.blur()
          onUnselect()
        }}
        className={
          'm-0 block min-w-[0.6em] resize-none overflow-hidden border-0 bg-transparent p-0 whitespace-pre select-text [field-sizing:content] outline-offset-2 ' +
          (active
            ? 'outline outline-1 outline-focus'
            : 'hover:outline hover:outline-1 hover:outline-line-strong')
        }
        style={{
          fontFamily: fonts[box.family],
          fontWeight: box.bold ? 700 : 400,
          color: css(box.color),
          lineHeight: 1.2,
          fontSize: 'inherit',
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
  newSize,
  onSelect,
  onAdd,
  onReplace,
  onText,
  onMove,
  onRemove,
  onUnselect,
}: TextCanvasProps) => {
  const t = useT()
  const sheet = useRef<HTMLDivElement>(null)
  const background = useBackground(image, points)

  if ((!text && !textFailed) || !ratio) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    )
  }
  const at = (value: number) => `${(value / points) * 100}cqw`
  const pointsPerPixel = () => points / (sheet.current?.clientWidth || points)

  const replaced = new Map(
    boxes.filter((box) => box.replaces !== null).map((box) => [box.replaces as number, box]),
  )
  const spans = text?.spans ?? []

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
    <div className="h-full overflow-auto bg-subtle px-6 py-8">
      <div
        ref={sheet}
        onPointerDown={press}
        className="relative mx-auto w-[min(100%,60rem)] cursor-text bg-white shadow-raised [container-type:inline-size]"
        style={{ aspectRatio: ratio }}
        aria-label={t('write.page')}
      >
        {image ? (
          <img src={image} alt="" draggable={false} className="block size-full" />
        ) : (
          <div className="flex size-full items-center justify-center">
            <Spinner />
          </div>
        )}
        {spans.map((span, index) => {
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
          return (
            <button
              key={index}
              type="button"
              aria-label={t('write.change', span.text)}
              onClick={() => onReplace(index)}
              className="absolute cursor-text rounded-[2px] border-0 bg-transparent p-0 hover:outline hover:outline-1 hover:outline-focus focus-visible:outline-2"
              style={{ left: at(span.x - 1), top, width: at(span.width + 2), height }}
            />
          )
        })}
        {boxes.map((box) => (
          <Box
            key={box.id}
            box={box}
            active={box.id === selected}
            at={at}
            pointsPerPixel={pointsPerPixel}
            onSelect={() => onSelect(box.id)}
            onText={(value) => onText(box.id, value)}
            onMove={(x, y) => onMove(box.id, x, y)}
            onRemove={() => onRemove(box.id)}
            onUnselect={onUnselect}
          />
        ))}
      </div>
    </div>
  )
}
