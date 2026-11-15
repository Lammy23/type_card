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
  else {
    localStorage.setItem(VAULT_KEY, path)
    saveKnown([path, ...knownVaults().filter((known) => known !== path)])
  }
}

const KNOWN_KEY = 'typecard.vaults'

function saveKnown(paths: readonly string[]): void {
  localStorage.setItem(KNOWN_KEY, JSON.stringify(paths))
}

/**
 * Every vault that has been opened on this computer, the most recent first,
 * so one can be chosen from a list instead of found again on disk. It is a
 * list of folders and nothing more: taking one off it leaves the folder alone.
 */
export function knownVaults(): string[] {
  let known: string[] = []
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KNOWN_KEY) ?? '[]')
    if (Array.isArray(kept)) known = kept.filter((path): path is string => typeof path === 'string' && path !== '')
  } catch {
    // A list that cannot be read is started again.
  }
  // The vault open last was remembered before there was a list.
  const last = rememberedVault()
  return last && !known.includes(last) ? [last, ...known] : known
}

/** Take a vault off the list. Its folder is not touched. */
export function forgetVault(path: string): void {
  saveKnown(knownVaults().filter((known) => known !== path))
  if (rememberedVault() === path) localStorage.removeItem(VAULT_KEY)
}

/** What a vault is called: the name of its folder. */
export function vaultName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
}
