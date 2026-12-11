import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  active?: boolean
  tone?: 'hud' | 'plain'
  children: ReactNode
}

export const IconButton = ({
  label,
  active = false,
  tone = 'plain',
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
      'inline-flex size-8 shrink-0 items-center justify-center rounded-control transition-colors duration-100 [&_svg]:size-[18px] [&_svg]:stroke-[1.75]',
      tone === 'hud'
        ? active
          ? 'bg-brand text-white'
          : 'text-hud-text hover:bg-hud-raised hover:text-hud-strong'
        : active
          ? 'bg-subtle text-text'
          : 'text-text-soft hover:bg-subtle hover:text-text',
      className,
    )}
    {...props}
  >
    {children}
  </button>
)
