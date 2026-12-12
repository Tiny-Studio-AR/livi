/** Lo que Windows-1252 tiene además de Latin-1: lo que las fuentes estándar del PDF
 * saben escribir. Lo mismo que acepta `win_ansi` en `pdf_text.rs`. */
const extra = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')

const fits = (letter: string) => {
  const code = letter.codePointAt(0) ?? 0
  return (
    letter === '\n' ||
    letter === '\r' ||
    letter === '\t' ||
    (code >= 0x20 && code <= 0x7e) ||
    (code >= 0xa0 && code <= 0xff) ||
    extra.has(letter)
  )
}

/** Las letras de `text` que el PDF no puede escribir, sin repetir. */
export const unwritable = (text: string) => [
  ...new Set([...text].filter((letter) => !fits(letter))),
]
