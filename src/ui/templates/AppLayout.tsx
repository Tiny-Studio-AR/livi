import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

type AppLayoutProps = {
  banner?: ReactNode
  header?: ReactNode
  panel?: ReactNode
  footer: ReactNode
  highlighted?: boolean
  children: ReactNode
}

export const AppLayout = ({
  banner,
  header,
  panel,
  footer,
  highlighted,
  children,
}: AppLayoutProps) => (
  <div className="flex h-full flex-col bg-canvas">
    {banner}
    {header && (
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-line px-5">
        {header}
      </header>
    )}
    <main
      className={cn(
        'min-h-0 flex-1 overflow-y-auto transition-colors duration-100',
        highlighted && 'bg-subtle',
      )}
    >
      {children}
    </main>
    {panel}
    <footer className="flex h-10 shrink-0 items-center justify-between gap-3 border-t border-line px-5">
      {footer}
    </footer>
  </div>
)
