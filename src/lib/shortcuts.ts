export type Shortcut = 'add' | 'paste' | 'run' | 'selectAll' | 'remove' | 'undo' | 'unselect'

type Key = { key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }

/** La acción de una tecla. `typing`: el foco está en un campo de texto, donde
 * pegar, borrar y deshacer son del campo. */
export const shortcutOf = (event: Key, typing: boolean): Shortcut | null => {
  if (event.altKey || event.shiftKey) return null
  const key = event.key.toLowerCase()
  if (event.ctrlKey) {
    if (key === 'o') return 'add'
    if (key === 'enter') return 'run'
    if (typing) return null
    if (key === 'v') return 'paste'
    if (key === 'a') return 'selectAll'
    if (key === 'z') return 'undo'
    return null
  }
  if (typing) return null
  if (key === 'delete') return 'remove'
  if (key === 'escape') return 'unselect'
  return null
}
