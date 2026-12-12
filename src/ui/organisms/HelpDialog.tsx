import { Dialog } from 'radix-ui'
import { CircleHelp, X } from 'lucide-react'
import { useT, type MessageKey } from '@/lib/i18n'
import { Button, IconButton } from '@/ui/atoms'
import { HowSteps } from '@/ui/molecules'

type Keys = [combo: string, does: MessageKey][]

const KeyList = ({ title, keys }: { title: string; keys: Keys }) => {
  const t = useT()
  return (
    <section className="min-w-0">
      <h3 className="m-0 mb-2 text-[14px] font-medium text-text">{title}</h3>
      <dl className="m-0 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5 text-[13px]">
        {keys.map(([combo, does]) => (
          <div key={does} className="contents">
            <dt className="whitespace-nowrap text-text tabular-nums">{combo}</dt>
            <dd className="m-0 text-text-soft">{t(does)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Cómo se usa Livi y los atajos. Se abre desde el pie. */
export const HelpDialog = () => {
  const t = useT()
  const general: Keys = [
    ['Ctrl + O', 'help.key.add'],
    ['Ctrl + V', 'help.key.paste'],
    ['Ctrl + Enter', 'help.key.run'],
    ['F6', 'help.key.region'],
    ['Ctrl + Z', 'help.key.undoClear'],
    [t('help.combo.move'), 'help.key.move'],
  ]
  const pages: Keys = [
    [t('help.combo.click'), 'help.key.pick'],
    [t('help.combo.range'), 'help.key.range'],
    ['Ctrl + A', 'help.key.all'],
    ['Esc', 'help.key.unselect'],
    [t('help.combo.remove'), 'help.key.remove'],
    ['Ctrl + Z', 'help.key.undo'],
    ['Ctrl + Y', 'help.key.redo'],
    [t('help.combo.view'), 'help.key.view'],
    [t('help.combo.arrows'), 'help.key.browse'],
  ]
  const write: Keys = [
    [t('help.combo.click'), 'help.key.write.click'],
    ['Esc', 'help.key.write.done'],
    [t('help.combo.remove'), 'help.key.write.delete'],
    [t('help.combo.pageTurn'), 'help.key.pageTurn'],
    [t('help.combo.zoom'), 'help.key.zoom'],
    [t('help.combo.arrows'), 'help.key.write.nudge'],
    ['Ctrl + Z / Y', 'help.key.write.undo'],
    ['Ctrl + F', 'help.key.write.find'],
    ['F6', 'help.key.write.region'],
  ]

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button variant="ghost" icon={<CircleHelp className="size-4" />}>
          {t('help.open')}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 dark:bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            ;(event.currentTarget as HTMLElement | null)?.focus()
          }}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100%-2rem)] w-[min(40rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-panel border border-line bg-canvas shadow-float outline-none"
        >
          <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line pr-2 pl-5">
            <Dialog.Title className="m-0 text-[15px] font-semibold text-text">
              {t('help.open')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label={t('dialog.close')}>
                <X />
              </IconButton>
            </Dialog.Close>
          </header>
          <div className="min-h-0 overflow-y-auto px-5 pt-5 pb-5">
            <HowSteps />
            <p className="mt-4 mb-0 text-[13px] text-pretty text-text-soft">
              {t('help.step.local')}
            </p>
            <div className="mt-5 grid grid-cols-3 gap-5 border-t border-line pt-4">
              <KeyList title={t('help.shortcuts')} keys={general} />
              <KeyList title={t('help.pages')} keys={pages} />
              <KeyList title={t('help.write')} keys={write} />
            </div>
            <p className="mt-5 mb-0 border-t border-line pt-4 text-[13px] text-pretty text-text-soft">
              {t('help.write.rotated')}
            </p>
            <p className="mt-2 mb-0 text-[13px] text-pretty text-text-soft">{t('write.legal')}</p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
