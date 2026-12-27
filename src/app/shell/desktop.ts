import { isDesktop } from '../../vault/index.ts'

/**
 * What makes a page in a native window behave like a program and not like a
 * page: which platform's window it is in, whether the keyboard or the mouse
 * was used last, and the browser habits that have to be kept from showing.
 * The rules are in the lammy-10k skill, in desktop.md and keyboard.md.
 */

/** macOS draws its own three window buttons, at the left. Everywhere else the app draws them, at the right. */
export const isMac = typeof navigator !== 'undefined' && /Macintosh|Mac OS X/.test(navigator.userAgent)

const MODIFIERS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock', 'OS'])

/**
 * Keys the webview would answer itself, as a browser does: reload, find in
 * page, print, the downloads list, view source, caret browsing. None of them
 * means anything in the app.
 */
function isBrowserKey(event: KeyboardEvent): boolean {
  const key = event.key.toLowerCase()
  if (key === 'f5' || key === 'f7') return true
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return false
  return ['r', 'f', 'g', 'p', 'j', 'u'].includes(key)
}

function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'submit', 'color'].includes(target.type)
}

/** Call once, before the first screen is drawn. */
export function actLikeADesktopApp(root: HTMLElement = document.documentElement): void {
  root.dataset.platform = isMac ? 'macos' : 'other'
  if (isDesktop) root.dataset.desktop = ''

  // Which was used last. What is opened from the keyboard appears at once;
  // only what the mouse opened may ease in (see the motion rules in frame.css).
  root.dataset.input = 'keyboard'
  window.addEventListener(
    'keydown',
    (event) => {
      if (!MODIFIERS.has(event.key)) root.dataset.input = 'keyboard'
    },
    true,
  )
  window.addEventListener('pointerdown', () => (root.dataset.input = 'pointer'), true)

  // In development the browser's own keys and menu are tools: reload, inspect.
  if (!isDesktop || !import.meta.env.PROD) return

  // The system's menu is right in a text field, for cut, copy and paste. Anywhere else it is the browser's, and says so.
  window.addEventListener('contextmenu', (event) => {
    if (!isTextField(event.target)) event.preventDefault()
  })

  // The browser's keys are stopped last of all, after the app has had the key:
  // several of the app's own listeners stand down for a key that something
  // else has already taken, and Ctrl+P is one of the app's. A listener added
  // to the window while a key is on its way down runs after every listener
  // that was there before it, so this one is added afresh for each key.
  const stop = (event: Event) => {
    if (event instanceof KeyboardEvent && isBrowserKey(event)) event.preventDefault()
  }
  window.addEventListener(
    'keydown',
    () => {
      window.removeEventListener('keydown', stop)
      window.addEventListener('keydown', stop)
    },
    true,
  )
}
