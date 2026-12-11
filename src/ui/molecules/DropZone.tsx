import { FolderOpen } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { Button } from '@/ui/atoms'

type DropZoneProps = {
  over: boolean
  onPick: () => void
}

export const DropZone = ({ over, onPick }: DropZoneProps) => {
  const t = useT()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-[20px] font-semibold tracking-[-0.01em] text-text">
          {over ? t('drop.over') : t('drop.title')}
        </h1>
        <p className="max-w-[360px] text-[13px] text-text-soft">{t('drop.body')}</p>
      </div>
      <Button variant="primary" icon={<FolderOpen className="size-4" />} onClick={onPick}>
        {t('files.add')}
      </Button>
    </div>
  )
}
