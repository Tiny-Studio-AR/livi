import { useId } from 'react'
import { RadioGroup } from 'radix-ui'

type Choice<T extends string> = {
  value: T
  label: string
  /** Qué pasa si se elige: va debajo del nombre, siempre a la vista. */
  hint?: string
}

type ChoiceListProps<T extends string> = {
  label: string
  value: T
  options: Choice<T>[]
  onValueChange: (value: T) => void
}

/** Opciones una debajo de la otra, cada una con su explicación. Se elige una. */
export const ChoiceList = <T extends string>({
  label,
  value,
  options,
  onValueChange,
}: ChoiceListProps<T>) => {
  const id = useId()
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      className="flex flex-col gap-0.5"
    >
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          aria-labelledby={`${id}-${option.value}`}
          aria-describedby={option.hint ? `${id}-${option.value}-hint` : undefined}
          className="group flex w-full items-start gap-3 rounded-control px-2.5 py-1.5 text-left transition-colors duration-100 hover:bg-subtle disabled:pointer-events-none disabled:opacity-60 data-[state=checked]:bg-canvas data-[state=checked]:shadow-raised dark:data-[state=checked]:bg-subtle"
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
                className="text-[13px] leading-[1.35] text-pretty text-text-soft"
              >
                {option.hint}
              </span>
            )}
          </span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}
