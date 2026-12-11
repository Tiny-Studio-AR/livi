import { ArrowUpRight } from 'lucide-react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useT } from '@/lib/i18n'

export const Credit = () => {
  const t = useT()
  return (
    <button
      type="button"
      onClick={() => openUrl('https://tinystudioar.com')}
      className="group flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] text-[12px] text-text-muted hover:text-text"
    >
      {t('credit.by')} Tiny Studio
      <ArrowUpRight className="size-3.5 transition-transform duration-150 group-hover:-translate-y-px group-hover:translate-x-px" />
    </button>
  )
}
