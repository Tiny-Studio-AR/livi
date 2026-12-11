import { useEffect, useState } from 'react'
import { cn } from '@/lib/cn'
import { sideRange } from '@/lib/goals'
import { useT } from '@/lib/i18n'
import { TextField } from '@/ui/atoms'

type PixelFieldProps = {
  label: string
  value: number | null
  placeholder?: string
  /** Vacío vale: sin tamaño elegido. */
  optional?: boolean
  onValueChange: (value: number | null) => void
  className?: string
}

const parse = (text: string) => {
  const value = Number.parseInt(text, 10)
  return value >= sideRange.min && value <= sideRange.max ? value : null
}

const show = (value: number | null) => (value === null ? '' : String(value))

/** Una medida en píxeles escrita a mano. Mientras lo escrito no sirve, sigue
 * valiendo la anterior y se marca entre qué medidas va; al salir del campo vuelve a
 * mostrarse la que vale. */
export const PixelField = ({
  label,
  value,
  placeholder,
  optional,
  onValueChange,
  className,
}: PixelFieldProps) => {
  const t = useT()
  const [text, setText] = useState(show(value))
  const invalid = text === '' ? !optional : parse(text) === null

  useEffect(() => {
    setText((current) => (parse(current) === value ? current : show(value)))
  }, [value])

  const change = (next: string) => {
    const digits = next.replace(/\D/g, '').slice(0, 5)
    setText(digits)
    const parsed = parse(digits)
    if (parsed !== null) onValueChange(parsed)
    else if (digits === '' && optional) onValueChange(null)
  }

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <TextField
        label={label}
        value={text}
        placeholder={placeholder}
        unit="px"
        inputMode="numeric"
        aria-invalid={invalid || undefined}
        onValueChange={change}
        onBlur={() => setText(show(value))}
      />
      {/* Siempre a la vista, para que el campo no salte al escribir. */}
      <p className={cn('m-0 text-[13px]', invalid ? 'text-text' : 'text-text-muted')}>
        {t('custom.side.range', sideRange)}
      </p>
    </div>
  )
}
