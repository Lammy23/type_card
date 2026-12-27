import { invoke } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useEffect, useSyncExternalStore } from 'react'
import { isNewer, versionOf } from '../core/version.ts'
import { isDesktop } from '../vault/index.ts'

/**
 * Whether there is a newer release of the app. It asks only when the person
 * did: Check now in Settings, or the check they switched on there. The request
 * is made by the program around the page (update.rs).
 */

export interface UpdateState {
  checking: boolean
  /** The newer version there is, or null when none is known of. */
  newer: string | null
  /** What the last check came to, in words. Null before the first. */
  said: string | null
}

let current: UpdateState = { checking: false, newer: null, said: null }
const listeners = new Set<() => void>()
function set(next: Partial<UpdateState>): void {
  current = { ...current, ...next }
  for (const listener of listeners) listener()
}

export function updateState(): UpdateState {
  return current
}

export async function checkForUpdate(): Promise<void> {
  if (!isDesktop || current.checking) return
  set({ checking: true })
  try {
    const found = versionOf(await invoke<string>('update_latest'))
    if (found === null) throw new Error('The newest release has no version number.')
    const newer = isNewer(found, __APP_VERSION__) ? found : null
    set({ checking: false, newer, said: newer ? `Version ${newer} is out. You have ${__APP_VERSION__}.` : 'You have the newest version.' })
  } catch (error) {
    // A newer version found earlier is still out.
    set({ checking: false, said: error instanceof Error ? error.message : String(error) })
  }
}

export function useUpdate(): UpdateState {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, updateState)
}

/** The page of a version's release, where its installer is. */
export function releasePage(version: string): string {
  return `https://github.com/Lammy23/type_card/releases/tag/v${version}`
}

/** Open that page in the person's browser. Nothing is downloaded or installed by the app. */
export function openReleasePage(version: string): void {
  void openUrl(releasePage(version)).catch(() => {})
}

const HOUR = 60 * 60 * 1000

/** While the person has it switched on: check now, and again once a day for as long as the app runs. */
export function useDailyUpdateCheck(on: boolean): void {
  useEffect(() => {
    if (!on) return
    let last = Date.now()
    void checkForUpdate()
    // Looked at each hour against the clock, because a timer of a whole day stands still while the computer sleeps.
    const timer = setInterval(() => {
      if (Date.now() - last < 24 * HOUR) return
      last = Date.now()
      void checkForUpdate()
    }, HOUR)
    return () => clearInterval(timer)
  }, [on])
}
