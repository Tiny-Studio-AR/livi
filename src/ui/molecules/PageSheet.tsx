import { cn } from '@/lib/cn'
import { Spinner } from '@/ui/atoms'

type PageSheetProps = {
  src?: string
  /** Proporción ancho / alto de la página sin girar. */
  ratio: number
  rotate: number
  /** `square` llena un cuadro; `area` usa todo el lugar de un contenedor con tamaño propio. */
  fit: 'square' | 'area'
  dimmed?: boolean
}

/** La hoja de una página, ya girada, entera adentro del lugar que le toca. */
export const PageSheet = ({ src, ratio, rotate, fit, dimmed }: PageSheetProps) => {
  const sideways = rotate % 180 !== 0
  const shown = sideways ? 1 / ratio : ratio
  const box =
    fit === 'area'
      ? { width: `min(100cqw, calc(100cqh * ${shown}))` }
      : shown >= 1
        ? { width: '100%' }
        : { height: '100%' }
  // Girada, el ancho de la imagen pasa a ser el alto de la hoja.
  const inner = { width: sideways ? `${100 / shown}%` : '100%' }

  return (
    <div
      className={cn(
        'flex items-center justify-center transition-opacity duration-150',
        dimmed && 'opacity-30',
      )}
      style={{ ...box, aspectRatio: shown }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          draggable={false}
          className="block max-w-none shrink-0 bg-white shadow-raised transition-transform duration-200 ease-out"
          style={{ ...inner, transform: `rotate(${rotate}deg)` }}
        />
      ) : (
        <Spinner />
      )}
    </div>
  )
}
