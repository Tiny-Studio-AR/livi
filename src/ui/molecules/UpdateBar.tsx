import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { installUpdate } from '@/lib/update'
import { Button } from '@/ui/atoms'

export const UpdateBar = ({ version }: { version: string }) => {
  const t = useT()
  const [installing, setInstalling] = useState(false)

  const install = () => {
    setInstalling(true)
    installUpdate().catch(() => setInstalling(false))
  }

  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-line bg-sidebar px-5">
      <span className="text-[13px] text-text">{t('update.available', version)}</span>
      <Button size="sm" variant="primary" disabled={installing} onClick={install}>
        {installing ? t('update.installing') : t('update.install')}
      </Button>
    </div>
  )
}
