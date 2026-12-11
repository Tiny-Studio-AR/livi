import { ToggleGroup } from 'radix-ui'

type Option<T extends string> = { value: T; label: string }

type SegmentedProps<T extends string> = {
  value: T
  options: Option<T>[]
  onValueChange: (value: T) => void
  label: string
}

/** Ocupa todo el ancho y reparte las opciones en partes iguales: los grupos
 * apilados terminan en el mismo borde. Si no entran, pasan a dos renglones. */
export const Segmented = <T extends string>({
  value,
  options,
  onValueChange,
  label,
}: SegmentedProps<T>) => (
  <ToggleGroup.Root
    type="single"
    value={value}
    aria-label={label}
    onValueChange={(next) => next && onValueChange(next as T)}
    className="flex w-full flex-wrap gap-0.5 rounded-control bg-subtle p-0.5"
  >
    {options.map((option) => (
      <ToggleGroup.Item
        key={option.value}
        value={option.value}
        className="h-7 min-w-12 flex-[1_0_auto] rounded-[6px] px-3 text-[13px] whitespace-nowrap text-text-soft transition-colors duration-100 hover:text-text focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-canvas data-[state=on]:text-text data-[state=on]:shadow-raised dark:data-[state=on]:bg-line-strong"
      >
        {option.label}
      </ToggleGroup.Item>
    ))}
  </ToggleGroup.Root>
)
