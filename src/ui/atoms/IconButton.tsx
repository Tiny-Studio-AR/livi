import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  active?: boolean
  children: ReactNode
}

export const IconButton = ({
  label,
  active = false,
  className,
  children,
  type = 'button',
  ...props
}: IconButtonProps) => (
  <button
    type={type}
    aria-label={label}
    aria-pressed={active || undefined}
    className={cn(
      'inline-flex size-8 shrink-0 items-center justify-center rounded-control transition-colors duration-100 disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-[18px] [&_svg]:stroke-[1.75]',
      active ? 'bg-subtle text-text' : 'text-text-soft hover:bg-subtle hover:text-text',
      className,
    )}
    {...props}
  >
    {children}
  </button>
)
