export type Shortcut =
  | 'add'
  | 'paste'
  | 'run'
  | 'selectAll'
  | 'remove'
  | 'undo'
  | 'redo'
  | 'unselect'
  | 'region'
  | 'previous'
  | 'next'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomFit'
  | 'find'
  | 'print'

type Key = { key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }

/** La acción de una tecla. `typing`: el foco está en un campo de texto, donde
 * pegar, borrar y deshacer son del campo. */
export const shortcutOf = (event: Key, typing: boolean): Shortcut | null => {
  if (event.altKey) return null
  const key = event.key.toLowerCase()
  if (event.shiftKey) return event.ctrlKey && key === 'z' && !typing ? 'redo' : null
  // F6 pasa de la lista a las opciones, como en el resto de Windows.
  if (key === 'f6') return event.ctrlKey ? null : 'region'
  if (event.ctrlKey) {
    if (key === 'o') return 'add'
    if (key === '+' || key === '=') return 'zoomIn'
    if (key === '-') return 'zoomOut'
    if (key === '0') return 'zoomFit'
    if (key === 'f') return 'find'
    if (key === 'p') return 'print'
    if (key === 'enter') return 'run'
    if (typing) return null
    if (key === 'v') return 'paste'
    if (key === 'a') return 'selectAll'
    if (key === 'z') return 'undo'
    if (key === 'y') return 'redo'
    return null
  }
  if (typing) return null
  if (key === 'delete') return 'remove'
  if (key === 'escape') return 'unselect'
  if (key === 'pageup') return 'previous'
  if (key === 'pagedown') return 'next'
  return null
}
