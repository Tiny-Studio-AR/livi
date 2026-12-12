import type { InputHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  label: string
  value: string
  onValueChange: (value: string) => void
  /** Lo que va después de lo escrito: una unidad, una extensión. */
  unit?: string
  /** Un ícono antes de lo escrito, que dice para qué es el campo. */
  icon?: ReactNode
}

export const TextField = ({
  label,
  value,
  onValueChange,
  unit,
  icon,
  className,
  ...props
}: TextFieldProps) => (
  <span
    className={cn(
      'flex h-8 min-w-0 items-center rounded-control border border-field bg-canvas text-[14px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus',
      className,
    )}
  >
    {icon && (
      <span aria-hidden className="flex shrink-0 pl-2.5 text-text-muted [&_svg]:size-4">
        {icon}
      </span>
    )}
    <input
      aria-label={label}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      spellCheck={false}
      autoComplete="off"
      className="h-full min-w-0 flex-1 bg-transparent px-3 text-text outline-none placeholder:text-text-muted"
      {...props}
    />
    {unit && <span className="shrink-0 pr-3 text-text-muted">{unit}</span>}
  </span>
)
