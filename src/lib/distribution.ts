import { invoke } from '@tauri-apps/api/core'

let store: Promise<boolean> | null = null

export const isStoreBuild = () =>
  (store ??= invoke<string>('distribution')
    .then((kind) => kind === 'store')
    .catch(() => false))
