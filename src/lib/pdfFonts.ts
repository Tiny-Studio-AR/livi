import type { Family } from './preview.ts'

/** Las fuentes de Windows que miden igual que las del PDF (Helvetica, Times, Courier). */
export const fonts: Record<Family, string> = {
  sans: 'Arial, "Liberation Sans", Helvetica, sans-serif',
  serif: '"Times New Roman", "Liberation Serif", Times, serif',
  mono: '"Courier New", "Liberation Mono", Courier, monospace',
}

/** Dónde cae la línea de base dentro de un renglón de 1,2 cuerpos, en cuerpos. Sale de
 * las medidas de cada fuente: así lo que se ve encima cae donde está en el PDF. */
export const baseline: Record<Family, number> = { sans: 0.9465, serif: 0.9375, mono: 0.8665 }
