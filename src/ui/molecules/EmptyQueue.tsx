import { useT } from '@/lib/i18n'
import { HowSteps } from './HowSteps'

/** La lista sin archivos enseña a usar Livi: los tres pasos, siempre a la vista. */
export const EmptyQueue = () => {
  const t = useT()
  return (
    <div className="flex h-full items-center justify-center px-8 py-6">
      <div className="flex w-full max-w-[26rem] flex-col gap-5">
        <h2 className="m-0 text-[15px] font-medium text-text">{t('how.title')}</h2>
        <HowSteps />
        <p className="m-0 border-t border-line pt-4 text-[13px] text-pretty text-text-soft">
          {t('how.tip')}
        </p>
      </div>
    </div>
  )
}
