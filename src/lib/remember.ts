import { restore, type Settings } from './goals.ts'

const KEY = 'livi.settings'

/** Lo elegido la última vez. Queda en esta compu, como todo lo demás. */
export const loadSettings = (): Settings => {
  try {
    return restore(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return restore(null)
  }
}

export const saveSettings = (settings: Settings) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Sin lugar para guardar, la próxima vez arranca con lo de siempre.
  }
}
