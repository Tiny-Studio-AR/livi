import type { ReactNode } from 'react'
import { Tooltip as RadixTooltip } from 'radix-ui'

type TooltipProps = {
  content: ReactNode
  children: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
}

export const TooltipProvider = ({ children }: { children: ReactNode }) => (
  <RadixTooltip.Provider delayDuration={350} skipDelayDuration={150}>
    {children}
  </RadixTooltip.Provider>
)

export const Tooltip = ({ content, children, side = 'top' }: TooltipProps) => (
  <RadixTooltip.Root>
    <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
    <RadixTooltip.Portal>
      <RadixTooltip.Content
        side={side}
        sideOffset={8}
        className="z-50 flex items-center gap-2 rounded-[6px] bg-ink px-2 py-1 text-[13px] text-white shadow-float dark:border dark:border-line-strong dark:bg-subtle"
      >
        {content}
      </RadixTooltip.Content>
    </RadixTooltip.Portal>
  </RadixTooltip.Root>
)
