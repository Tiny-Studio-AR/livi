/** Dónde se consigue la extensión de Windows que abre ese archivo: la búsqueda de
 * Microsoft Store con el nombre de la que le falta. */
export const codecStore = (name: string) => {
  const extension = /\.avif$/i.test(name) ? 'AV1 Video Extension' : 'HEIF Image Extensions'
  return `https://apps.microsoft.com/search?query=${encodeURIComponent(extension)}`
}
