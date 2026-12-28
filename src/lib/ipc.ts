import { invoke } from '@tauri-apps/api/core'

export type FileKind = 'image' | 'pdf' | 'text' | 'table'

export type FileInfo = {
  path: string
  name: string
  kind: FileKind
  bytes: number
}

export type Inspection = {
  files: FileInfo[]
  /** Nombres de lo que no se agregó. */
  skipped: string[]
}

export const inspectFiles = (paths: string[]) => invoke<Inspection>('inspect_files', { paths })

/** Lo que llegó al abrir: archivos y si vinieron de "Comprimir con Livi". */
export type Launch = { files: string[]; compress: boolean }

export const launchFiles = () => invoke<Launch>('launch_files')

/** Los archivos copiados en el Explorador, para pegarlos en la lista. */
export const clipboardFiles = () => invoke<string[]>('clipboard_files')
