import type { ReactNode } from 'react'

type AppLayoutProps = {
  banner?: ReactNode
  /** Arriba de la columna izquierda, a la altura del encabezado de la cola. */
  brand: ReactNode
  /** Columna izquierda: cómo se usa Livi, mientras la lista está vacía. Con archivos
   * no va: el lugar es para ellos. */
  side?: ReactNode
  header: ReactNode
  /** Un aviso sobre la lista, entre el encabezado y los archivos. */
  notice?: ReactNode
  /** Columna derecha: qué hacer con los archivos y el botón que lo hace. */
  panel?: ReactNode
  footer: ReactNode
  /** Hay archivos arrastrándose sobre la ventana. */
  highlighted?: boolean
  children: ReactNode
}

export const AppLayout = ({
  banner,
  brand,
  side,
  header,
  notice,
  panel,
  footer,
  highlighted,
  children,
}: AppLayoutProps) => (
  <div className="relative flex h-full flex-col bg-canvas">
    {/* Soltar vale en toda la ventana: el borde lo dice esté donde esté el cursor. */}
    {highlighted && (
      <div className="pointer-events-none absolute inset-0 z-30 border-2 border-brand" />
    )}
    {banner}
    <div className="flex min-h-0 flex-1">
      {side && (
        <aside className="flex w-64 shrink-0 flex-col border-r border-line bg-sidebar min-[1000px]:w-80">
          <div className="flex h-13 shrink-0 items-center border-b border-line px-5">{brand}</div>
          <div className="min-h-0 flex-1">{side}</div>
        </aside>
      )}
      {/* Con archivos, en una ventana muy ancha la lista no se estira: el nombre, su peso
          y la cruz quedan cerca, alineados con los botones de arriba. */}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className={`flex min-h-0 w-full flex-1 flex-col ${panel ? 'max-w-[68rem]' : ''}`}>
          <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-line px-5">
            {header}
          </header>
          {notice}
          {/* La cola es un contenedor: sus filas se acomodan a su ancho, no al de la ventana. */}
          <main data-region="list" className="@container min-h-0 flex-1 overflow-y-auto">
            {children}
          </main>
        </div>
      </section>
      {panel && (
        <aside
          data-region="options"
          className="flex w-[22rem] shrink-0 flex-col border-l border-line bg-sidebar min-[1100px]:w-[25rem] min-[1500px]:w-[28rem]"
        >
          {panel}
        </aside>
      )}
    </div>
    <footer className="flex h-12 shrink-0 items-center justify-between gap-3 border-t border-line px-5">
      {footer}
    </footer>
  </div>
)
