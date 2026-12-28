/** Copia un texto. Devuelve si se pudo. */
export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Sin permiso para el portapapeles, se copia como lo haría Ctrl + C en un campo.
    const back = document.activeElement
    const field = document.createElement('textarea')
    field.value = text
    field.className = 'fixed opacity-0'
    document.body.append(field)
    field.select()
    const done = document.execCommand('copy')
    field.remove()
    if (back instanceof HTMLElement) back.focus({ preventScroll: true })
    return done
  }
}
