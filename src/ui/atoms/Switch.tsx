import { Switch as RadixSwitch } from 'radix-ui'

type SwitchProps = {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: string
}

export const Switch = ({ checked, onCheckedChange, label }: SwitchProps) => (
  <RadixSwitch.Root
    checked={checked}
    onCheckedChange={onCheckedChange}
    aria-label={label}
    className="relative h-5 w-[34px] shrink-0 rounded-full bg-line-strong transition-colors duration-150 data-[state=checked]:bg-brand"
  >
    <RadixSwitch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow-raised transition-transform duration-150 data-[state=checked]:translate-x-4" />
  </RadixSwitch.Root>
)
