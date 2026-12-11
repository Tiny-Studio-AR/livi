import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nContext, systemLanguage, translate } from '@/lib/i18n'
import type { Prefs } from '@/lib/prefs'
import { loadPrefs, savePrefs } from '@/lib/remember'
import { useTheme } from '@/lib/theme'
import { TooltipProvider } from '@/ui/atoms'
import { MainWindow } from '@/windows/main/MainWindow'
import './styles.css'

const App = () => {
  const [prefs, setPrefs] = useState(loadPrefs)
  const lang = prefs.language === 'auto' ? systemLanguage() : prefs.language
  const t = useMemo(() => translate(lang), [lang])
  useTheme(prefs.theme, true)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const change = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    savePrefs(next)
  }

  return (
    <I18nContext.Provider value={t}>
      <TooltipProvider>
        <MainWindow lang={lang} prefs={prefs} onPrefs={change} />
      </TooltipProvider>
    </I18nContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
