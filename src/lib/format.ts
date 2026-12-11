const units = ['B', 'KB', 'MB', 'GB'] as const

export const formatBytes = (bytes: number, locale: string) => {
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1
  // "1 MB", no "1,0 MB": el cero de más no dice nada.
  const number = value.toLocaleString(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
  return `${number} ${units[unit]}`
}
