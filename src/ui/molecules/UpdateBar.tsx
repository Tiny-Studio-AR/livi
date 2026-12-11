import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { installUpdate } from '@/lib/update'
import { X } from 'lucide-react'
import { Button, IconButton } from '@/ui/atoms'

export const UpdateBar = ({ version, onDismiss }: { version: string; onDismiss: () => void }) => {
  const t = useT()
  const [state, setState] = useState<'idle' | 'installing' | 'failed'>('idle')

  const install = () => {
    setState('installing')
    installUpdate().catch(() => setState('failed'))
  }

  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-line bg-sidebar px-5">
      <span role="status" className="text-[14px] text-text">
        {state === 'failed' ? t('update.failed') : t('update.available', version)}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <Button size="sm" variant="primary" disabled={state === 'installing'} onClick={install}>
          {state === 'installing' ? t('update.installing') : t('update.install')}
        </Button>
        <IconButton label={t('files.dismiss')} onClick={onDismiss}>
          <X />
        </IconButton>
      </span>
    </div>
  )
}
