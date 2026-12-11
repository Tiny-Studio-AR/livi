import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'hud-primary'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'sm' | 'md'
  icon?: ReactNode
}

const variants: Record<Variant, string> = {
  primary:
    'bg-ink text-white hover:bg-[#2b2b34] dark:bg-white dark:text-ink dark:hover:bg-[#e4e4e8]',
  secondary:
    'border border-line-strong bg-canvas text-text hover:bg-subtle active:bg-line-strong/60',
  ghost: 'text-text-soft hover:bg-subtle hover:text-text',
  'hud-primary': 'bg-hud-strong text-hud hover:opacity-90',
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
      'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-control font-medium whitespace-nowrap transition-colors duration-100 disabled:pointer-events-none disabled:opacity-50',
      size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-[13px]',
      variants[variant],
      className,
    )}
    {...props}
  >
    {icon}
    {children}
  </button>
)
