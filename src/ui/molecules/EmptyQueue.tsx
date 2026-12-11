import { useT } from '@/lib/i18n'
import { HowSteps } from './HowSteps'

/** Con la lista vacía, la columna de al lado enseña a usar Livi: los tres pasos. */
export const EmptyQueue = () => {
  const t = useT()
  return (
    <div className="h-full overflow-y-auto">
      <div className="flex min-h-full flex-col justify-center gap-5 px-5 py-6">
        <h2 className="m-0 text-[15px] font-medium text-text">{t('how.title')}</h2>
        <HowSteps />
        {/* En una ventana baja entran los tres pasos y nada más. */}
        <p className="m-0 border-t border-line pt-4 text-[13px] text-pretty text-text-soft [@media(max-height:640px)]:hidden">
          {t('how.tip')}
        </p>
      </div>
    </div>
  )
}
