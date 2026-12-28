import type { ReactNode } from 'react'

type ReaderLayoutProps = {
  /** La barra de arriba: volver, el nombre, la página, el zoom y las acciones. */
  bar: ReactNode
  /** La búsqueda, debajo de la barra, cuando está abierta. */
  find?: ReactNode
  /** Un renglón abajo: qué hay abierto y qué está elegido. */
  footer?: ReactNode
  children: ReactNode
}

/** Un archivo abierto para leer: ocupa toda la ventana. */
export const ReaderLayout = ({ bar, find, footer, children }: ReaderLayoutProps) => (
  <div className="flex h-full flex-col bg-canvas">
    <header className="flex h-13 shrink-0 items-center gap-1 border-b border-line px-2">
      {bar}
    </header>
    {find}
    <main className="relative min-h-0 flex-1">{children}</main>
    {footer && (
      <footer className="flex h-9 shrink-0 items-center gap-6 border-t border-line px-3 text-[13px] text-text-soft tabular-nums">
        {footer}
      </footer>
    )}
  </div>
)
