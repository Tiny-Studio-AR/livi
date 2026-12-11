import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/cn'

export const Spinner = ({ className }: { className?: string }) => (
  <LoaderCircle
    aria-hidden
    className={cn('size-4 shrink-0 animate-spin stroke-[1.75] text-text-muted', className)}
  />
)
