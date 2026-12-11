import { useEffect } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'

export type Theme = 'auto' | 'light' | 'dark'

const query = window.matchMedia('(prefers-color-scheme: dark)')

const resolve = (theme: Theme) => (theme === 'auto' ? (query.matches ? 'dark' : 'light') : theme)

export const useTheme = (theme: Theme, syncTitleBar: boolean) => {
  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = resolve(theme)
    }
    apply()
    if (syncTitleBar) {
      getCurrentWindow()
        .setTheme(theme === 'auto' ? null : theme)
        .catch(() => undefined)
    }
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [theme, syncTitleBar])
}
