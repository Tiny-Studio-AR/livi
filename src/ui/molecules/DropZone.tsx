import { FileUp, FolderOpen } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { Button } from '@/ui/atoms'

type DropZoneProps = {
  over: boolean
  disabled?: boolean
  /** Con archivos en la cola, el botón principal es el de la acción, no este. */
  secondary?: boolean
  onPick: () => void
}

/** La columna por donde entran los archivos: arrastrar o buscar. */
export const DropZone = ({ over, disabled, secondary, onPick }: DropZoneProps) => {
  const t = useT()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <FileUp className="size-8 stroke-[1.5] text-text-muted" aria-hidden />
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-[17px] font-semibold tracking-[-0.01em] text-balance text-text">
          {over ? t('drop.over') : t('drop.title')}
        </h1>
        <p className="text-[12px] text-balance text-text-soft">{t('drop.body')}</p>
      </div>
      <Button
        variant={secondary ? 'secondary' : 'primary'}
        icon={<FolderOpen className="size-4" />}
        onClick={onPick}
        disabled={disabled}
      >
        {t('files.browse')}
      </Button>
    </div>
  )
}
