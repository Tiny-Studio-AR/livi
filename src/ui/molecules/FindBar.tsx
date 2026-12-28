import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { IconButton, TextField, Tooltip } from '@/ui/atoms'

type FindBarProps = {
  /** Qué se busca y dónde: nombra el campo. */
  label: string
  query: string
  /** Cuántos resultados hay o por qué no hay. */
  status: string
  /** Hay más de un resultado para recorrer. */
  many: boolean
  onQuery: (query: string) => void
  onStep: (by: 1 | -1) => void
  onClose: () => void
}

/** Pone el foco en la búsqueda, recién abierta o ya a la vista. */
export const focusFind = () =>
  requestAnimationFrame(() => {
    const field = document.querySelector<HTMLInputElement>('[data-reader-find]')
    field?.focus()
    field?.select()
  })

/** La búsqueda de un archivo abierto, debajo de su barra. */
export const FindBar = ({ label, query, status, many, onQuery, onStep, onClose }: FindBarProps) => {
  const t = useT()
  return (
    <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line bg-sidebar px-3">
      <TextField
        data-reader-find
        type="search"
        icon={<Search />}
        label={label}
        placeholder={label}
        value={query}
        onValueChange={onQuery}
        className="w-72"
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            onStep(event.shiftKey ? -1 : 1)
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
          }
        }}
      />
      <Tooltip content={t('reader.find.previous')}>
        <IconButton label={t('reader.find.previous')} onClick={() => onStep(-1)} disabled={!many}>
          <ChevronUp />
        </IconButton>
      </Tooltip>
      <Tooltip content={t('reader.find.next')}>
        <IconButton label={t('reader.find.next')} onClick={() => onStep(1)} disabled={!many}>
          <ChevronDown />
        </IconButton>
      </Tooltip>
      <p role="status" className="m-0 min-w-0 truncate pl-1 text-[13px] text-text-soft">
        {status}
      </p>
      <Tooltip content={t('reader.find.close')}>
        <IconButton label={t('reader.find.close')} onClick={onClose} className="ml-auto">
          <X />
        </IconButton>
      </Tooltip>
    </div>
  )
}
