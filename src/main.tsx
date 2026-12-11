import { StrictMode, useEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nContext, systemLanguage, translate } from '@/lib/i18n'
import { useTheme } from '@/lib/theme'
import { TooltipProvider } from '@/ui/atoms'
import { MainWindow } from '@/windows/main/MainWindow'
import './styles.css'

const App = () => {
  const lang = systemLanguage()
  const t = useMemo(() => translate(lang), [lang])
  useTheme('auto', true)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  return (
    <I18nContext.Provider value={t}>
      <TooltipProvider>
        <MainWindow locale={lang === 'es' ? 'es-AR' : 'en-US'} />
      </TooltipProvider>
    </I18nContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
