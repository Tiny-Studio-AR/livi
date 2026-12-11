import { useEffect, useState, type ReactNode } from 'react'
import { Dialog } from 'radix-ui'
import { getVersion } from '@tauri-apps/api/app'
import { open } from '@tauri-apps/plugin-dialog'
import { openUrl } from '@tauri-apps/plugin-opener'
import { ArrowUpRight, Settings as Gear, X } from 'lucide-react'
import { useT } from '@/lib/i18n'
import type { Prefs } from '@/lib/prefs'
import { Button, ChoiceList, IconButton } from '@/ui/atoms'
import { LanguageSelect, ThemeSwitch } from '@/ui/molecules'

type SettingsDialogProps = {
  prefs: Prefs
  /** La política que corresponde al idioma en uso. */
  privacyUrl: string
  onPrefs: (patch: Partial<Prefs>) => void
  /** Muestra de nuevo la bienvenida. */
  onWelcome: () => void
  /** Vuelve las opciones del panel (preajuste, formato, tamaño) a las de siempre.
   * Sin esto, ya están como siempre o hay una tarea en marcha. */
  onResetChoices?: () => void
}

type Where = 'beside' | 'folder'

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-x-4 border-b border-line py-4 last:border-b-0">
    <span className="pt-1.5 text-[14px] text-text">{label}</span>
    <div className="min-w-0">{children}</div>
  </div>
)

/** Lo poco que se configura: idioma, tema, dónde se guarda y las opciones recordadas. */
export const SettingsDialog = ({
  prefs,
  privacyUrl,
  onPrefs,
  onWelcome,
  onResetChoices,
}: SettingsDialogProps) => {
  const t = useT()
  const [opened, setOpened] = useState(false)
  const [version, setVersion] = useState('')
  // Elegir "en una carpeta" todavía no cambia nada: falta decir cuál.
  const [where, setWhere] = useState<Where>('beside')

  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => undefined)
  }, [])

  const toggle = (next: boolean) => {
    if (next) setWhere(prefs.dest ? 'folder' : 'beside')
    setOpened(next)
  }

  const pickWhere = (next: Where) => {
    setWhere(next)
    if (next === 'beside') onPrefs({ dest: null })
  }

  const pickFolder = async () => {
    const folder = await open({ directory: true, defaultPath: prefs.dest ?? undefined })
    if (typeof folder === 'string') onPrefs({ dest: folder })
  }

  return (
    <Dialog.Root open={opened} onOpenChange={toggle}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" icon={<Gear className="size-4" />}>
          {t('settings.title')}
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
            <Dialog.Title className="m-0 text-[15px] font-semibold text-text">
              {t('settings.title')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label={t('dialog.close')}>
                <X />
              </IconButton>
            </Dialog.Close>
          </header>
          <div className="min-h-0 overflow-y-auto px-5">
            <Row label={t('settings.language')}>
              <LanguageSelect
                value={prefs.language}
                onValueChange={(language) => onPrefs({ language })}
              />
            </Row>
            <Row label={t('settings.theme')}>
              <ThemeSwitch value={prefs.theme} onValueChange={(theme) => onPrefs({ theme })} />
            </Row>
            <Row label={t('settings.save')}>
              <div className="flex flex-col gap-2">
                <ChoiceList<Where>
                  label={t('settings.save')}
                  value={where}
                  options={[
                    {
                      value: 'beside',
                      label: t('settings.save.beside'),
                      hint: t('settings.save.besideHint'),
                    },
                    {
                      value: 'folder',
                      label: t('settings.save.folder'),
                      hint: prefs.dest ?? t('settings.save.folderHint'),
                    },
                  ]}
                  onValueChange={pickWhere}
                />
                {where === 'folder' && (
                  <span className="pl-[2.375rem]">
                    <Button onClick={pickFolder}>
                      {t(prefs.dest ? 'settings.save.change' : 'settings.save.pick')}
                    </Button>
                  </span>
                )}
              </div>
            </Row>
            <Row label={t('settings.choices')}>
              <div className="flex flex-col items-start gap-2.5 pt-1.5">
                <p className="m-0 text-[13px] text-pretty text-text-soft">
                  {t('settings.choices.body')}
                </p>
                <Button onClick={onResetChoices} disabled={!onResetChoices}>
                  {t('settings.choices.reset')}
                </Button>
              </div>
            </Row>
          </div>
          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-line py-2 pr-3 pl-5">
            <span className="min-w-0 truncate text-[13px] text-text-soft">
              {version && t('settings.about', version)}
            </span>
            <span className="flex shrink-0 gap-1">
              <Button
                variant="ghost"
                onClick={() => {
                  setOpened(false)
                  onWelcome()
                }}
              >
                {t('settings.welcome')}
              </Button>
              <Button variant="ghost" onClick={() => openUrl(privacyUrl)}>
                {t('settings.privacy')}
                <ArrowUpRight className="size-3.5" />
              </Button>
            </span>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
