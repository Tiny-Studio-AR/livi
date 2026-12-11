import { ToggleGroup } from 'radix-ui'

type Option<T extends string> = { value: T; label: string }

type SegmentedProps<T extends string> = {
  value: T
  options: Option<T>[]
  onValueChange: (value: T) => void
  label: string
}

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
    className="inline-flex rounded-control bg-subtle p-0.5"
  >
    {options.map((option) => (
      <ToggleGroup.Item
        key={option.value}
        value={option.value}
        className="h-7 min-w-12 rounded-[6px] px-3 text-[13px] text-text-soft transition-colors duration-100 hover:text-text disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-canvas data-[state=on]:text-text data-[state=on]:shadow-raised"
      >
        {option.label}
      </ToggleGroup.Item>
    ))}
  </ToggleGroup.Root>
)
