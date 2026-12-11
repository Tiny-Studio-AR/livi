import { Select as RadixSelect } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'

type Option<T extends string> = { value: T; label: string }

type SelectProps<T extends string> = {
  value: T
  options: Option<T>[]
  onValueChange: (value: T) => void
  label: string
}

export const Select = <T extends string>({
  value,
  options,
  onValueChange,
  label,
}: SelectProps<T>) => (
  <RadixSelect.Root value={value} onValueChange={(next) => onValueChange(next as T)}>
    <RadixSelect.Trigger
      aria-label={label}
      className="inline-flex h-8 w-full min-w-36 items-center justify-between gap-2 rounded-control border border-line-strong bg-canvas pr-2 pl-3 text-[13px] text-text hover:bg-subtle"
    >
      <RadixSelect.Value />
      <RadixSelect.Icon>
        <ChevronDown className="size-4 text-text-muted" />
      </RadixSelect.Icon>
    </RadixSelect.Trigger>
    <RadixSelect.Portal>
      <RadixSelect.Content
        position="popper"
        sideOffset={4}
        className="z-50 min-w-[var(--radix-select-trigger-width)] rounded-panel border border-line bg-canvas p-1 shadow-float"
      >
        <RadixSelect.Viewport>
          {options.map((option) => (
            <RadixSelect.Item
              key={option.value}
              value={option.value}
              className="flex h-8 cursor-default items-center justify-between gap-3 rounded-[6px] px-2.5 text-[13px] text-text outline-none data-[highlighted]:bg-subtle"
            >
              <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
              <RadixSelect.ItemIndicator>
                <Check className="size-4 text-brand" />
              </RadixSelect.ItemIndicator>
            </RadixSelect.Item>
          ))}
        </RadixSelect.Viewport>
      </RadixSelect.Content>
    </RadixSelect.Portal>
  </RadixSelect.Root>
)
