export type PdfTurn = 'right' | 'half' | 'left'

/** Equilibrado se nota poco; menor peso es para mandar por mail o subir a un formulario. */
export type PdfLevel = 'balanced' | 'smallest'

export type PdfTarget = 'jpg' | 'png' | 'markdown'

export type PdfChoice =
  | { action: 'pages' }
  | { action: 'merge' }
  | { action: 'split' }
  | { action: 'rotate'; turn: PdfTurn }
  | { action: 'compress'; level: PdfLevel }
  | { action: 'convert'; to: PdfTarget }

export type PdfAction = PdfChoice['action']

export const pdfActions: PdfAction[] = ['pages', 'merge', 'split', 'rotate', 'compress', 'convert']

export const pdfTurns: PdfTurn[] = ['right', 'half', 'left']

export const pdfLevels: PdfLevel[] = ['balanced', 'smallest']

export const pdfTargets: PdfTarget[] = ['jpg', 'png', 'markdown']

export const defaultPdfChoice: Record<PdfAction, PdfChoice> = {
  pages: { action: 'pages' },
  merge: { action: 'merge' },
  split: { action: 'split' },
  rotate: { action: 'rotate', turn: 'right' },
  compress: { action: 'compress', level: 'balanced' },
  convert: { action: 'convert', to: 'jpg' },
}

/** Unir necesita al menos dos archivos. */
export const canRun = (choice: PdfChoice, count: number) =>
  choice.action === 'merge' ? count >= 2 : count >= 1
