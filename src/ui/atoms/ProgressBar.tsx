type ProgressBarProps = {
  value: number
  max: number
  label: string
}

export const ProgressBar = ({ value, max, label }: ProgressBarProps) => (
  <div
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={max}
    aria-valuenow={value}
    className="h-1 w-full overflow-hidden rounded-full bg-line-strong"
  >
    <div
      className="h-full rounded-full bg-brand transition-[width] duration-200 ease-out"
      style={{ width: `${max > 0 ? (value / max) * 100 : 0}%` }}
    />
  </div>
)
