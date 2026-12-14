export type Language = 'auto' | 'es' | 'en'

export type Theme = 'auto' | 'light' | 'dark'

/** Lo que se elige en Configuración. Vale para toda la app y queda en esta compu. */
export type Prefs = {
  language: Language
  theme: Theme
  /** La carpeta para todo lo nuevo; sin carpeta, cada archivo va al lado de su original. */
  dest: string | null
  /** Ya pasó por la bienvenida. */
  onboarded: boolean
  /** Ya leyó el aviso de Editar texto. */
  legalSeen: boolean
  /** Ya vio la guía de Editar texto, que lleva el aviso. */
  guideSeen: boolean
}

export const defaultPrefs: Prefs = {
  language: 'auto',
  theme: 'auto',
  dest: null,
  onboarded: false,
  legalSeen: false,
  guideSeen: false,
}

const languages: Language[] = ['auto', 'es', 'en']
const themes: Theme[] = ['auto', 'light', 'dark']

/** Lo guardado la vez anterior. Lo que no se reconoce vuelve a lo de siempre. */
export const restorePrefs = (saved: unknown): Prefs => {
  if (typeof saved !== 'object' || saved === null) return defaultPrefs
  const raw = saved as Record<string, unknown>
  return {
    language: languages.includes(raw.language as Language)
      ? (raw.language as Language)
      : defaultPrefs.language,
    theme: themes.includes(raw.theme as Theme) ? (raw.theme as Theme) : defaultPrefs.theme,
    dest: typeof raw.dest === 'string' && raw.dest.trim() ? raw.dest : null,
    onboarded: raw.onboarded === true,
    legalSeen: raw.legalSeen === true,
    guideSeen: raw.guideSeen === true,
  }
}
