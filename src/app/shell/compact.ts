import { useSyncExternalStore } from 'react'
import { LogicalSize, PhysicalSize, getCurrentWindow } from '@tauri-apps/api/window'
import { isDesktop } from '../../vault/index.ts'

/**
 * The compact window: small, and kept above other windows, for typing beside
 * a video or a page of notes. Only the desktop app has it.
 *
 * Nothing here changes the layout. The screens tighten up by themselves when
 * the window is small (see the short-window rules in styles.css), so dragging
 * the window small by hand gives the same layout without staying on top.
 */

const COMPACT_KEY = 'typecard.compact'
const SIZE_KEY = 'typecard.compact.restore'
const COMPACT = { width: 500, height: 430 }
const COMPACT_MIN = { width: 380, height: 340 }
const NORMAL = { width: 1120, height: 760 }
const NORMAL_MIN = { width: 640, height: 520 }

const listeners = new Set<() => void>()
let compact = isDesktop && localStorage.getItem(COMPACT_KEY) === 'on'

export const canCompact = isDesktop

/** Whether the window is in its compact form, kept up to date wherever it is shown. */
export function useCompact(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => compact,
  )
}

/** Make the window compact and on top, or put it back as it was. */
export async function setCompact(next: boolean): Promise<void> {
  if (!isDesktop || next === compact) return
  const window = getCurrentWindow()
  if (next) {
    // Remember the size to come back to, in the screen's own pixels.
    const size = await window.innerSize()
    localStorage.setItem(SIZE_KEY, JSON.stringify({ width: size.width, height: size.height }))
    await window.setMinSize(new LogicalSize(COMPACT_MIN.width, COMPACT_MIN.height))
    await window.setSize(new LogicalSize(COMPACT.width, COMPACT.height))
    await window.setAlwaysOnTop(true)
  } else {
    await window.setAlwaysOnTop(false)
    await window.setMinSize(new LogicalSize(NORMAL_MIN.width, NORMAL_MIN.height))
    await window.setSize(restoreSize())
  }
  compact = next
  localStorage.setItem(COMPACT_KEY, next ? 'on' : 'off')
  for (const listener of listeners) listener()
}

function restoreSize(): PhysicalSize | LogicalSize {
  try {
    const saved = JSON.parse(localStorage.getItem(SIZE_KEY) ?? 'null') as { width?: unknown; height?: unknown } | null
    if (saved && typeof saved.width === 'number' && typeof saved.height === 'number' && saved.width > 0 && saved.height > 0) {
      return new PhysicalSize(saved.width, saved.height)
    }
  } catch {
    // Fall through to the usual size.
  }
  return new LogicalSize(NORMAL.width, NORMAL.height)
}

/**
 * The app starts at its usual size whatever it was when it closed. If it was
 * compact then, make it compact again.
 */
export async function restoreCompact(): Promise<void> {
  if (!compact) return
  compact = false
  // The size saved before is the one to come back to, so it is not overwritten here.
  const saved = localStorage.getItem(SIZE_KEY)
  await setCompact(true)
  if (saved) localStorage.setItem(SIZE_KEY, saved)
}
