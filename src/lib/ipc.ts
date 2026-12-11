import { invoke } from '@tauri-apps/api/core'

export type FileKind = 'image' | 'pdf' | 'text'

export type FileInfo = {
  path: string
  name: string
  kind: FileKind
  bytes: number
}

export type Inspection = {
  files: FileInfo[]
  skipped: number
}

export const inspectFiles = (paths: string[]) => invoke<Inspection>('inspect_files', { paths })

/** Lo que llegó al abrir: archivos y si vinieron de "Comprimir con Livi". */
export type Launch = { files: string[]; compress: boolean }

export const launchFiles = () => invoke<Launch>('launch_files')
