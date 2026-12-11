import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  /** `lg`: el botón de la acción principal; si el texto no entra, baja de renglón. */
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
}

const variants: Record<Variant, string> = {
  primary:
    'bg-ink text-white hover:bg-[#2b2b34] disabled:bg-subtle disabled:text-text-muted dark:bg-white dark:text-ink dark:hover:bg-[#e4e4e8] dark:disabled:bg-subtle dark:disabled:text-text-muted',
  secondary:
    'border border-line-strong bg-canvas text-text hover:bg-subtle active:bg-line-strong/60 disabled:opacity-50',
  ghost: 'text-text-soft hover:bg-subtle hover:text-text disabled:opacity-50',
  // Lo que no tiene vuelta: el rojo de los errores, en el texto y el borde.
  danger:
    'border border-danger/45 bg-canvas text-danger hover:bg-danger/10 active:bg-danger/15 disabled:opacity-50',
}

const sizes = {
  sm: 'h-7 px-2.5 text-[13px] whitespace-nowrap',
  md: 'h-8 px-3 text-[14px] whitespace-nowrap',
  lg: 'min-h-10 px-4 py-2 text-[15px] text-balance',
}

export const Button = ({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) => (
  <button
    type={type}
    className={cn(
      'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-control font-medium transition-colors duration-100 disabled:pointer-events-none [&_svg]:stroke-[1.75]',
      sizes[size],
      variants[variant],
      className,
    )}
    {...props}
  >
    {icon}
    {children}
  </button>
)
