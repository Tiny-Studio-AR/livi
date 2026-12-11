export type PdfTurn = 'right' | 'half' | 'left'

export type PdfChoice =
  | { action: 'merge' }
  | { action: 'split' }
  | { action: 'rotate'; turn: PdfTurn }
  | { action: 'pages' }
  | { action: 'markdown' }

export type PdfAction = PdfChoice['action']

export const pdfActions: PdfAction[] = ['pages', 'merge', 'split', 'rotate', 'markdown']

export const pdfTurns: PdfTurn[] = ['right', 'half', 'left']

export const defaultPdfChoice: Record<PdfAction, PdfChoice> = {
  merge: { action: 'merge' },
  split: { action: 'split' },
  rotate: { action: 'rotate', turn: 'right' },
  pages: { action: 'pages' },
  markdown: { action: 'markdown' },
}

/** Unir necesita al menos dos archivos. */
export const canRun = (choice: PdfChoice, count: number) =>
  choice.action === 'merge' ? count >= 2 : count >= 1
