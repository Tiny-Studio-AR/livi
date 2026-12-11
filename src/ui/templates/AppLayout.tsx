import type { ReactNode } from 'react'

/** El ancho de la columna de opciones: el pie lo repite para seguir su línea. */
const OPTIONS_WIDTH = 'w-[22rem] min-[1100px]:w-[25rem] min-[1500px]:w-[28rem]'

type AppLayoutProps = {
  banner?: ReactNode
  /** El encabezado de la lista. Sin archivos no va: la zona de soltar ocupa todo. */
  header?: ReactNode
  /** Un aviso sobre la lista, entre el encabezado y los archivos. */
  notice?: ReactNode
  /** Columna derecha: qué hacer con los archivos y el botón que lo hace. Sin archivos,
   * cómo se usa Livi: la columna no cambia de lado. */
  panel?: ReactNode
  /** El pie: la marca a la izquierda, los enlaces de la app y quién la hace. */
  footer: { brand: ReactNode; links: ReactNode; credit: ReactNode }
  /** Hay archivos arrastrándose sobre la ventana. */
  highlighted?: boolean
  children: ReactNode
}

export const AppLayout = ({
  banner,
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
      {/* Con archivos, en una ventana muy ancha la lista no se estira: el nombre, su peso
          y la cruz quedan cerca, alineados con los botones de arriba. */}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className={`flex min-h-0 w-full flex-1 flex-col ${header ? 'max-w-[68rem]' : ''}`}>
          {header && (
            <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-line px-5">
              {header}
            </header>
          )}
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
          className={`flex shrink-0 flex-col border-l border-line bg-sidebar ${OPTIONS_WIDTH}`}
        >
          {panel}
        </aside>
      )}
    </div>
    {/* Con la columna de opciones, el pie sigue su línea: los enlaces de la app quedan
        debajo de ella y no la cruzan. */}
    <footer className="flex h-12 shrink-0 border-t border-line">
      <div className="flex min-w-0 flex-1 items-center justify-between gap-3 px-5">
        {footer.brand}
        <span className="flex items-center gap-1">
          {!panel && footer.links}
          <span className={panel ? undefined : 'pl-3'}>{footer.credit}</span>
        </span>
      </div>
      {panel && (
        <div
          className={`flex shrink-0 items-center justify-between border-l border-line bg-sidebar px-2 ${OPTIONS_WIDTH}`}
        >
          {footer.links}
        </div>
      )}
    </footer>
  </div>
)
