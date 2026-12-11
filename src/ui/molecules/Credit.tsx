import { ArrowUpRight } from 'lucide-react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useT } from '@/lib/i18n'

const SITE = 'https://tinystudioar.com'

export const Credit = () => {
  const t = useT()
  return (
    <a
      href={SITE}
      onClick={(event) => {
        event.preventDefault()
        openUrl(SITE)
      }}
      className="group flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] text-[13px] text-text-muted hover:text-text"
    >
      {t('credit.by')} Tiny Studio
      <ArrowUpRight className="size-3.5 transition-transform duration-150 group-hover:-translate-y-px group-hover:translate-x-px" />
    </a>
  )
}
