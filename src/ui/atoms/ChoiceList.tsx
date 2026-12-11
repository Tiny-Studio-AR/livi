import { useCallback, useId, useSyncExternalStore } from 'react'
import { RadioGroup } from 'radix-ui'
import { cn } from '@/lib/cn'
import { Tooltip } from './Tooltip'

type Choice<T extends string> = {
  value: T
  label: string
  /** Qué pasa si se elige: va debajo del nombre. */
  hint?: string
}

type ChoiceListProps<T extends string> = {
  label: string
  value: T
  options: Choice<T>[]
  onValueChange: (value: T) => void
  /** Hasta este alto de ventana, solo la opción elegida muestra su explicación; las
   * otras la dan al pasar el cursor o el foco. */
  dense?: number
}

/** Si la ventana mide como mucho ese alto. */
const useShortWindow = (height?: number) => {
  const query = height ? `(max-height: ${height}px)` : null
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!query) return () => undefined
      const media = window.matchMedia(query)
      media.addEventListener('change', notify)
      return () => media.removeEventListener('change', notify)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => (query ? window.matchMedia(query).matches : false))
}

/** Opciones una debajo de la otra, cada una con su explicación. Se elige una. */
export const ChoiceList = <T extends string>({
  label,
  value,
  options,
  onValueChange,
  dense,
}: ChoiceListProps<T>) => {
  const id = useId()
  const folded = useShortWindow(dense)
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      className="flex flex-col gap-0.5"
    >
      {options.map((option) => (
        <Tooltip
          key={option.value}
          content={option.hint}
          side="left"
          off={!folded || !option.hint || option.value === value}
        >
          {/* La explicación cuelga de este envoltorio y no de la opción: las dos marcan
              su estado en el mismo atributo y se pisarían. */}
          <div>
            <RadioGroup.Item
              value={option.value}
              aria-labelledby={`${id}-${option.value}`}
              aria-describedby={option.hint ? `${id}-${option.value}-hint` : undefined}
              className={cn(
                'group flex w-full items-start gap-3 rounded-control px-2.5 text-left transition-colors duration-100 hover:bg-subtle disabled:pointer-events-none disabled:opacity-60 data-[state=checked]:bg-canvas data-[state=checked]:shadow-raised dark:data-[state=checked]:bg-subtle',
                // Plegada, la lista va más apretada: es para ventanas donde falta alto.
                folded ? 'py-1' : 'py-1.5',
              )}
            >
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-text-muted group-data-[state=checked]:border-brand">
                <RadioGroup.Indicator className="size-2 rounded-full bg-brand" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span id={`${id}-${option.value}`} className="text-[14px] leading-5 text-text">
                  {option.label}
                </span>
                {option.hint && (
                  <span
                    id={`${id}-${option.value}-hint`}
                    className={cn(
                      'text-[13px] leading-[1.35] text-pretty [overflow-wrap:anywhere] text-text-soft',
                      folded && 'group-data-[state=unchecked]:sr-only',
                    )}
                  >
                    {option.hint}
                  </span>
                )}
              </span>
            </RadioGroup.Item>
          </div>
        </Tooltip>
      ))}
    </RadioGroup.Root>
  )
}
