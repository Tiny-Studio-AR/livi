import { Slider as RadixSlider } from 'radix-ui'

type SliderProps = {
  label: string
  value: number
  min: number
  max: number
  step?: number
  disabled?: boolean
  onValueChange: (value: number) => void
}

export const Slider = ({
  label,
  value,
  min,
  max,
  step = 1,
  disabled,
  onValueChange,
}: SliderProps) => (
  <RadixSlider.Root
    value={[value]}
    min={min}
    max={max}
    step={step}
    disabled={disabled}
    onValueChange={([next]) => onValueChange(next)}
    className="relative flex h-8 min-w-20 flex-1 touch-none items-center select-none data-[disabled]:opacity-50"
  >
    <RadixSlider.Track className="relative h-1 grow rounded-full bg-line-strong">
      <RadixSlider.Range className="absolute h-full rounded-full bg-text-soft" />
    </RadixSlider.Track>
    <RadixSlider.Thumb
      aria-label={label}
      className="block size-4 rounded-full border border-line-strong bg-white shadow-raised"
    />
  </RadixSlider.Root>
)
