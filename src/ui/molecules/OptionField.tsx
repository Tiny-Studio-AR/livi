import type { ReactNode } from 'react'

type OptionFieldProps = {
  label: string
  children: ReactNode
}

// Fila de una grilla de dos columnas: la etiqueta toma el ancho de la más larga.
export const OptionField = ({ label, children }: OptionFieldProps) => (
  <div className="contents">
    <span className="text-[12px] text-text-muted">{label}</span>
    <div className="min-w-0">{children}</div>
  </div>
)
