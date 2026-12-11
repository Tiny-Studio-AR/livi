import { useEffect, useState } from 'react'
import { sideRange } from '@/lib/goals'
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
 * valiendo la anterior; al salir del campo vuelve a mostrarse. */
export const PixelField = ({
  label,
  value,
  placeholder,
  optional,
  onValueChange,
  className,
}: PixelFieldProps) => {
  const [text, setText] = useState(show(value))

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
    <TextField
      label={label}
      value={text}
      placeholder={placeholder}
      unit="px"
      inputMode="numeric"
      onValueChange={change}
      onBlur={() => setText(show(value))}
      className={className}
    />
  )
}
