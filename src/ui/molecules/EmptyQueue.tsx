import { useT } from '@/lib/i18n'

/** La cola sin archivos: dice para qué sirve Livi. */
export const EmptyQueue = () => {
  const t = useT()
  return (
    <div className="flex h-full items-center justify-center px-8">
      <ul className="m-0 flex max-w-[400px] list-none flex-col gap-2.5 p-0 text-center text-[13px] text-pretty text-text-soft">
        <li>{t('queue.empty.shrink')}</li>
        <li>{t('queue.empty.join')}</li>
        <li>{t('queue.empty.convert')}</li>
      </ul>
    </div>
  )
}
