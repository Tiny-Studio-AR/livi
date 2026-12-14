import { Fragment, memo, useLayoutEffect, useRef } from 'react'
import { baseline, fonts } from '@/lib/pdfFonts'
import type { PageText, Span } from '@/lib/preview'
import { gapBetween, hitRange } from '@/lib/reader'
import { Spinner } from '@/ui/atoms'

/** Cuánto de un tramo ocupan sus primeras letras, de 0 a 1. Se cuenta por letras: la
 * letra del PDF no está en Windows para medirla. */
const partOf = (span: Span, letters: number) =>
  span.text.length ? Math.min(1, Math.max(0, letters / span.text.length)) : 0

/** Un resultado de la búsqueda en esta página: el tramo y si es el que está abierto. */
export type PageHit = { index: number; current: boolean }

type TextLayerProps = { text: PageText; scale: number }

/** El texto de la página, invisible y encima del dibujo: se puede elegir y copiar. */
const TextLayer = memo(({ text, scale }: TextLayerProps) => {
  const layer = useRef<HTMLDivElement>(null)

  // Las letras de Windows no miden lo mismo que las del PDF: cada tramo se estira o se
  // achica hasta su ancho real, así lo elegido cae sobre lo que se ve.
  useLayoutEffect(() => {
    const spans = [...(layer.current?.querySelectorAll<HTMLElement>('[data-width]') ?? [])]
    const widths = spans.map((span) => span.offsetWidth)
    spans.forEach((span, at) => {
      const wanted = Number(span.dataset.width) * scale
      span.style.transform =
        widths[at] > 0 && wanted > 0 ? `scaleX(${wanted / widths[at]})` : 'none'
    })
  }, [text, scale])

  return (
    <div
      ref={layer}
      className="absolute inset-0 cursor-text overflow-hidden leading-[1.2] whitespace-pre text-transparent select-text"
    >
      {text.spans.map((span, at) => {
        const next = text.spans[at + 1]
        const gap = next ? gapBetween(span, next) : '\n'
        const top = (span.y - baseline[span.family] * span.size) * scale
        return (
          <Fragment key={at}>
            <span
              data-width={span.width}
              className="absolute origin-top-left"
              style={{
                left: span.x * scale,
                top,
                fontSize: span.size * scale,
                fontFamily: fonts[span.family],
                fontWeight: span.bold ? 700 : 400,
              }}
            >
              {span.text}
            </span>
            {/* Lo que separa un tramo del siguiente al copiar, pegado al final del tramo. */}
            {gap && (
              <span
                className="absolute"
                style={{
                  left: (span.x + span.width) * scale,
                  top,
                  fontSize: span.size * scale,
                }}
              >
                {gap}
              </span>
            )}
          </Fragment>
        )
      })}
    </div>
  )
})

type ReaderPageProps = {
  /** Tamaño en pantalla, en píxeles. */
  width: number
  height: number
  image?: string
  /** `null`: la página no tiene texto que se pueda leer. */
  text?: PageText | null
  query: string
  hits: PageHit[]
  label: string
}

/** Una página del PDF para leer: el dibujo, su texto para elegir y lo encontrado. */
export const ReaderPage = memo(
  ({ width, height, image, text, query, hits, label }: ReaderPageProps) => {
    const scale = text ? width / text.width : 0
    return (
      // La hoja es papel blanco también con el tema oscuro, como en Editar texto.
      <section
        aria-label={label}
        className="relative shrink-0 bg-white shadow-raised outline-1 outline-black/10"
        style={{ width, height }}
      >
        {image ? (
          <img
            src={image}
            alt=""
            draggable={false}
            className="pointer-events-none absolute inset-0 size-full"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Spinner />
          </div>
        )}
        {text &&
          hits.map(({ index, current }) => {
            const span = text.spans[index]
            const range = span && hitRange(span.text, query)
            if (!range) return null
            const start = partOf(span, range.from)
            const end = partOf(span, range.to)
            // Un poco de margen: contar por letras se corre algo en las palabras con i y l.
            const pad = span.size * scale * 0.2
            return (
              <span
                key={index}
                data-current={current || undefined}
                aria-hidden
                className={
                  current
                    ? 'pointer-events-none absolute bg-brand/45 outline-2 outline-brand-strong'
                    : 'pointer-events-none absolute bg-brand/25'
                }
                style={{
                  left: (span.x + start * span.width) * scale - pad,
                  top: (span.y - span.size * 0.95) * scale - 1,
                  width: (end - start) * span.width * scale + pad * 2,
                  height: span.size * 1.2 * scale + 2,
                }}
              />
            )
          })}
        {text && <TextLayer text={text} scale={scale} />}
      </section>
    )
  },
)
