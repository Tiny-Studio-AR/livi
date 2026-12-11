import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/cn'

type SizeChangeProps = {
  before: string
  after: string
  ratio: number
}

/** Peso antes y después. El verde marca solo el ahorro. */
export const SizeChange = ({ before, after, ratio }: SizeChangeProps) => {
  const percent = Math.round((ratio - 1) * 100)
  const sign = percent > 0 ? '+' : percent < 0 ? '−' : ''
  return (
    <span className="flex items-center justify-end gap-1.5 text-[12px] tabular-nums">
      <span className="text-text-muted">{before}</span>
      <ArrowRight aria-hidden className="size-3 stroke-[1.75] text-text-muted" />
      <span className="text-text">{after}</span>
      <span
        className={cn(
          'w-12 text-right font-medium',
          percent < 0 ? 'text-positive' : 'text-text-soft',
        )}
      >
        {sign}
        {Math.abs(percent)} %
      </span>
    </span>
  )
}
