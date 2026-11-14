import { isTauri } from '@tauri-apps/api/core'

export type { Vault } from './vault.ts'

/** True inside the desktop app, false in an ordinary browser tab. */
export const isDesktop = isTauri()

const VAULT_KEY = 'typecard.vault'

/** The vault that was open last time, so the app can reopen it. */
export function rememberedVault(): string | null {
  return localStorage.getItem(VAULT_KEY)
}

export function rememberVault(path: string | null): void {
  if (path === null) localStorage.removeItem(VAULT_KEY)
  else localStorage.setItem(VAULT_KEY, path)
}
