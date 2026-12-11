import { Dialog } from 'radix-ui'
import { CircleHelp, X } from 'lucide-react'
import { useT, type MessageKey } from '@/lib/i18n'
import { Button, IconButton } from '@/ui/atoms'

const steps: MessageKey[] = ['help.step.add', 'help.step.goal', 'help.step.save', 'help.step.local']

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

/** Qué hace Livi, en cuatro renglones, y los atajos. Se abre desde el pie. */
export const HelpDialog = () => {
  const t = useT()
  const general: Keys = [
    ['Ctrl + O', 'help.key.add'],
    ['Ctrl + V', 'help.key.paste'],
    ['Ctrl + Enter', 'help.key.run'],
  ]
  const pages: Keys = [
    [t('help.combo.click'), 'help.key.pick'],
    [t('help.combo.range'), 'help.key.range'],
    ['Ctrl + A', 'help.key.all'],
    [t('help.combo.remove'), 'help.key.remove'],
    ['Ctrl + Z', 'help.key.undo'],
    [t('help.combo.view'), 'help.key.view'],
  ]

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button variant="ghost" icon={<CircleHelp className="size-4" />}>
          {t('help.open')}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[4px]" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            ;(event.currentTarget as HTMLElement | null)?.focus()
          }}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100%-2rem)] w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-panel border border-line bg-canvas shadow-float outline-none"
        >
          <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line pr-2 pl-5">
            <Dialog.Title className="m-0 text-[14px] font-medium text-text">
              {t('help.open')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label={t('dialog.close')}>
                <X />
              </IconButton>
            </Dialog.Close>
          </header>
          <div className="min-h-0 overflow-y-auto px-5 pt-4 pb-5">
            <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-[14px] text-pretty text-text marker:text-text-muted">
              {steps.map((step) => (
                <li key={step} className="pl-1">
                  {t(step)}
                </li>
              ))}
            </ol>
            <div className="mt-5 grid grid-cols-2 gap-6 border-t border-line pt-4">
              <KeyList title={t('help.shortcuts')} keys={general} />
              <KeyList title={t('help.pages')} keys={pages} />
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
