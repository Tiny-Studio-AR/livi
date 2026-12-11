import { FileUp, FolderSearch } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { Button } from '@/ui/atoms'

type DropZoneProps = {
  over: boolean
  disabled?: boolean
  onPick: () => void
}

/** Por donde entran los archivos cuando la lista está vacía: arrastrar o buscar. Ocupa
 * todo el lugar de la lista, que es donde van a quedar. */
export const DropZone = ({ over, disabled, onPick }: DropZoneProps) => {
  const t = useT()
  return (
    <div className="h-full p-5">
      <div
        className={cn(
          'flex h-full flex-col items-center justify-center gap-5 rounded-panel border border-dashed px-8 text-center transition-colors duration-100',
          over ? 'border-brand bg-subtle' : 'border-field',
        )}
      >
        <FileUp className="size-12 stroke-[1.25] text-text-muted" aria-hidden />
        <div className="flex flex-col gap-2">
          <h1 className="m-0 font-display text-[24px] leading-8 font-semibold tracking-[-0.01em] text-balance text-text">
            {over ? t('drop.over') : t('drop.title')}
          </h1>
          <p className="m-0 text-[15px] text-balance text-text-soft">{t('drop.body')}</p>
        </div>
        <Button
          variant="primary"
          size="lg"
          icon={<FolderSearch className="size-4" />}
          onClick={onPick}
          disabled={disabled}
        >
          {t('files.browse')}
        </Button>
      </div>
    </div>
  )
}
