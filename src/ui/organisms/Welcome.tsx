import { useT } from '@/lib/i18n'
import type { Prefs } from '@/lib/prefs'
import { Button } from '@/ui/atoms'
import { HowSteps, LanguageSelect, Logo, ThemeSwitch } from '@/ui/molecules'

type WelcomeProps = {
  prefs: Prefs
  onPrefs: (patch: Partial<Prefs>) => void
  /** Ya la vio: no vuelve a aparecer sola. */
  onDone: () => void
}

/** La primera vez, en una sola pantalla: qué es Livi, idioma y tema a la izquierda;
 * cómo se usa a la derecha. Se vuelve a ver desde Configuración. */
export const Welcome = ({ prefs, onPrefs, onDone }: WelcomeProps) => {
  const t = useT()

  return (
    <main className="flex h-full overflow-y-auto bg-canvas px-10 py-8">
      <div className="m-auto grid w-full max-w-[60rem] grid-cols-2 items-stretch">
        <section className="flex flex-col items-start pr-12">
          <Logo height={28} />
          <h1 className="mt-8 mb-0 font-display text-[28px] leading-tight font-semibold tracking-[-0.02em] text-balance text-text">
            {t('welcome.title')}
          </h1>
          <p className="mt-3 mb-0 text-[15px] leading-relaxed text-pretty text-text-soft">
            {t('welcome.body')}
          </p>
          <div className="mt-8 grid w-full grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-5 gap-y-3">
            <span className="text-[14px] text-text-soft">{t('settings.language')}</span>
            <LanguageSelect
              value={prefs.language}
              onValueChange={(language) => onPrefs({ language })}
            />
            <span className="text-[14px] text-text-soft">{t('settings.theme')}</span>
            <ThemeSwitch value={prefs.theme} onValueChange={(theme) => onPrefs({ theme })} />
          </div>
          <span className="mt-8">
            <Button variant="primary" size="lg" autoFocus onClick={onDone}>
              {t('welcome.start')}
            </Button>
          </span>
        </section>

        {/* El filete acompaña todo el alto de la columna de al lado. */}
        <section className="flex flex-col justify-center gap-5 border-l border-line pl-12">
          <h2 className="m-0 text-[17px] font-semibold text-text">{t('how.title')}</h2>
          <HowSteps />
          <p className="m-0 border-t border-line pt-4 text-[13px] text-pretty text-text-soft">
            {t('how.tip')}
          </p>
        </section>
      </div>
    </main>
  )
}
