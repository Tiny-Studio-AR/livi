import { useT } from '@/lib/i18n'
import type { Language, Theme } from '@/lib/prefs'
import { Segmented, Select } from '@/ui/atoms'

type Field<T> = { value: T; onValueChange: (value: T) => void }

/** Cada idioma se llama como lo llaman quienes lo hablan: no se traduce. */
export const LanguageSelect = ({ value, onValueChange }: Field<Language>) => {
  const t = useT()
  return (
    <Select<Language>
      label={t('settings.language')}
      value={value}
      options={[
        { value: 'auto', label: t('settings.auto') },
        { value: 'es', label: 'Español' },
        { value: 'en', label: 'English' },
      ]}
      onValueChange={onValueChange}
    />
  )
}

export const ThemeSwitch = ({ value, onValueChange }: Field<Theme>) => {
  const t = useT()
  return (
    <Segmented<Theme>
      label={t('settings.theme')}
      value={value}
      options={[
        { value: 'auto', label: t('settings.auto') },
        { value: 'light', label: t('settings.themeLight') },
        { value: 'dark', label: t('settings.themeDark') },
      ]}
      onValueChange={onValueChange}
    />
  )
}
