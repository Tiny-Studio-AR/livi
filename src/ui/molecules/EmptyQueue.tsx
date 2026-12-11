import { useT } from '@/lib/i18n'

/** La cola sin archivos: dice qué va a aparecer ahí. */
export const EmptyQueue = () => {
  const t = useT()
  return (
    <div className="flex h-full items-center justify-center px-8 text-center">
      <p className="max-w-[300px] text-[13px] text-pretty text-text-muted">{t('queue.empty')}</p>
    </div>
  )
}
