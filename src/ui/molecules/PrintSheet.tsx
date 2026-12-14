import { createPortal } from 'react-dom'

type PrintSheetProps = { pages: string[] }

/** Las páginas que se mandan a imprimir. En pantalla no se ven: solo existen al imprimir,
 * en lugar de la ventana. */
export const PrintSheet = ({ pages }: PrintSheetProps) =>
  createPortal(
    <div className="print-sheet" aria-hidden>
      {pages.map((url, at) => (
        <img key={at} src={url} alt="" />
      ))}
    </div>,
    document.body,
  )
