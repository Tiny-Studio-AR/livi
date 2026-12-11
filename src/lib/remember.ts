import { restore, type Settings } from './goals.ts'
import { restorePrefs, type Prefs } from './prefs.ts'

const SETTINGS = 'livi.settings'
const PREFS = 'livi.prefs'

// Todo queda en esta compu, como lo demás. Sin lugar para guardar, la próxima
// vez Livi arranca con lo de siempre.

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Nada que hacer: se pierde lo elegido, no el trabajo.
  }
}

/** Lo elegido la última vez en el panel. */
export const loadSettings = (): Settings => restore(read(SETTINGS))

export const saveSettings = (settings: Settings) => write(SETTINGS, settings)

/** Lo elegido en Configuración. */
export const loadPrefs = (): Prefs => restorePrefs(read(PREFS))

export const savePrefs = (prefs: Prefs) => write(PREFS, prefs)
