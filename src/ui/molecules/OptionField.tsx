import type { ReactNode } from 'react'

type OptionFieldProps = {
  label: string
  children: ReactNode
}

export const OptionField = ({ label, children }: OptionFieldProps) => (
  <div className="flex items-center gap-3">
    <span className="w-24 shrink-0 text-[12px] text-text-muted">{label}</span>
    {children}
  </div>
)
