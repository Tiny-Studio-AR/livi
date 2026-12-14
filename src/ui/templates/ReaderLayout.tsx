import type { ReactNode } from 'react'

type ReaderLayoutProps = {
  /** La barra de arriba: volver, el nombre, la página, el zoom y las acciones. */
  bar: ReactNode
  /** La búsqueda, debajo de la barra, cuando está abierta. */
  find?: ReactNode
  children: ReactNode
}

/** Un PDF abierto para leer: ocupa toda la ventana. */
export const ReaderLayout = ({ bar, find, children }: ReaderLayoutProps) => (
  <div className="flex h-full flex-col bg-canvas">
    <header className="flex h-13 shrink-0 items-center gap-1 border-b border-line px-2">
      {bar}
    </header>
    {find}
    <main className="relative min-h-0 flex-1">{children}</main>
  </div>
)
