/**
 * Shortcuts a person can reassign. Each is written as a chord such as
 * "Ctrl+M" or "ArrowLeft": modifiers first, in a fixed order, then the key.
 *
 * During play every letter is part of an answer, so a shortcut must be a key
 * that types nothing: a letter or digit only with Ctrl or Alt, or a key such
 * as an arrow, Home, End or a function key.
 */

export type ShortcutId = 'edit' | 'back' | 'forward' | 'current' | 'compare'

export interface ShortcutInfo {
  id: ShortcutId
  label: string
  about: string
  /** Where it works. */
  where: string
  fallback: string
}

export const SHORTCUTS: readonly ShortcutInfo[] = [
  {
    id: 'edit',
    label: 'Edit this question',
    about: 'Opens the question on screen, or the one looked back at, to change its answers, clue or explanation.',
    where: 'Play, Mastery',
    fallback: 'Ctrl+M',
  },
  {
    id: 'back',
    label: 'Look back',
    about: 'Shows the card before the one on screen. Cards looked back at cannot be answered again.',
    where: 'Play',
    fallback: 'ArrowLeft',
  },
  {
    id: 'forward',
    label: 'Look forward',
    about: 'Steps back toward the card being asked. It goes no further than that card.',
    where: 'Play',
    fallback: 'ArrowRight',
  },
  {
    id: 'current',
    label: 'Back to the question',
    about: 'Returns from looking back straight to the card being asked. Typing does the same.',
    where: 'Play',
    fallback: 'End',
  },
  {
    id: 'compare',
    label: 'Compare side by side',
    about: 'Puts the small "Not this one" picture beside the question at the same size, or back again. It stays that way for the rest of the session.',
    where: 'Play',
    fallback: 'ArrowUp',
  },
]

/** Keys the app uses for something fixed, so none can be taken for a shortcut. */
const RESERVED = new Set(['Escape', 'Enter', 'Tab', 'Backspace', 'Delete', ' ', 'F1', 'F2', 'F3'])

/**
 * The chords that open the list of every key, wherever you are. They are
 * fixed, so the way to find out what a key does can never be lost.
 * "Ctrl+?" is Ctrl+/ with Shift held.
 */
export const HELP_CHORDS: readonly string[] = ['F1', 'Ctrl+/', 'Ctrl+?']

/** Leaves a session for good: a lesson is dropped, where Escape would keep it to resume. Fixed, as Escape is. */
export const QUIT_CHORD = 'Ctrl+Q'

/** Shows the sidebar or puts it away. Fixed, as it is in every desktop program that has one. */
export const SIDEBAR_CHORD = 'Ctrl+B'

/** Zoom in, out and back to 100%, with and without Shift. Fixed, as they are in every browser. */
export const ZOOM_CHORDS: readonly string[] = ['Ctrl+=', 'Ctrl++', 'Ctrl+-', 'Ctrl+_', 'Ctrl+0']

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock', 'OS'])

/** The chord a key press makes, such as "Ctrl+M". Null for a press of a modifier on its own. */
export function chordOf(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key
  const parts: string[] = []
  if (event.ctrlKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  // Shift on a character is already in the character: "?" is not "Shift+/".
  if (event.shiftKey && (key.length > 1 || /[A-Z]/.test(key))) parts.push('Shift')
  if (event.metaKey) parts.push('Meta')
  parts.push(key === ' ' ? 'Space' : key)
  return parts.join('+')
}

/** Why a chord cannot be used for a shortcut, or null if it can. */
export function problemWith(chord: string, id: ShortcutId, assigned: Record<ShortcutId, string>): string | null {
  const parts = chord.split('+')
  const key = parts.at(-1) ?? ''
  const modified = parts.includes('Ctrl') || parts.includes('Alt') || parts.includes('Meta')
  if ((RESERVED.has(key === 'Space' ? ' ' : key) && !modified) || HELP_CHORDS.includes(chord) || ZOOM_CHORDS.includes(chord) || chord === QUIT_CHORD || chord === SIDEBAR_CHORD) return `${describe(chord)} already does something fixed.`
  if (key.length === 1 && !modified) return 'A key that types something is needed for answers. Hold Ctrl or Alt with it.'
  for (const other of SHORTCUTS) {
    if (other.id !== id && assigned[other.id] === chord) return `${describe(chord)} is already used for ${other.label}.`
  }
  return null
}

/** Each shortcut's chord, with the person's choices over the fallbacks. */
export function resolveShortcuts(chosen: Partial<Record<ShortcutId, string>>): Record<ShortcutId, string> {
  return Object.fromEntries(SHORTCUTS.map((shortcut) => [shortcut.id, chosen[shortcut.id] ?? shortcut.fallback])) as Record<
    ShortcutId,
    string
  >
}

/** Whether a key press is the chord. */
export function pressed(event: KeyboardEvent, chord: string): boolean {
  return chordOf(event) === chord
}

const NAMES: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Ctrl: 'Ctrl',
  Space: 'Space',
}

/** A chord as it is shown on a key cap: "Ctrl+M", "←". */
export function describe(chord: string): string {
  return chord
    .split('+')
    .map((part) => NAMES[part] ?? part)
    .join('+')
}
