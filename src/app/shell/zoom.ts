import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getSettings, onSettingsChange, updateSettings, ZOOM_LEVELS } from '../../settings.ts'
import { isDesktop } from '../../vault/index.ts'

/**
 * Zoom: the whole app drawn larger or smaller, text, controls and pictures
 * together, as VS Code and a browser zoom. Ctrl+= and Ctrl+- step through
 * `ZOOM_LEVELS` from anywhere, and Ctrl+0 puts it back to 100%.
 *
 * Only the desktop app has it. The webview is zoomed as a whole, so the page
 * lays itself out for the smaller window it then has. A browser tab has its
 * own zoom on the same keys, which is left to it.
 */
export const canZoom = isDesktop

/** What a key press asks of the zoom, or null if it is not a zoom key. */
export function zoomKey(event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>): 'in' | 'out' | 'reset' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null
  // The key as typed, for keyboards with a key of its own for +, and the key's place for the number pad.
  if (event.key === '=' || event.key === '+' || event.code === 'NumpadAdd') return 'in'
  if (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract') return 'out'
  if (event.key === '0' || event.code === 'Numpad0' || event.code === 'Digit0') return 'reset'
  return null
}

/** Draw the app a step larger (1) or smaller (-1). It stops at the ends. */
export function zoomBy(step: 1 | -1): void {
  const at = ZOOM_LEVELS.findIndex((level) => level === getSettings().zoom)
  const next = ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, (at < 0 ? ZOOM_LEVELS.indexOf(100) : at) + step))]
  if (next !== getSettings().zoom) updateSettings({ zoom: next })
}

export function resetZoom(): void {
  if (getSettings().zoom !== 100) updateSettings({ zoom: 100 })
}

/** Zoom the window as the settings say, now and whenever they change. Call once, before the first screen. */
export function showZoom(): void {
  if (!canZoom) return
  let shown: number | null = null
  const apply = () => {
    const zoom = getSettings().zoom
    if (zoom === shown) return
    shown = zoom
    void getCurrentWebview()
      .setZoom(zoom / 100)
      .catch(() => {
        // Without the permission the app is drawn at 100%, as it was.
      })
  }
  apply()
  onSettingsChange(apply)
}
