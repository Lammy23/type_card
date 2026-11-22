/**
 * The on-screen keyboard's layout, and which key comes next.
 *
 * Keys are named by `KeyboardEvent.code`, which is the key's place on the
 * board and not the letter it types, so a key lights up under your finger
 * whatever layout Windows is set to. The labels are a US QWERTY board.
 */

export interface KeyCap {
  code: string
  label: string
  /** Width in key units. A letter key is 1. */
  width?: number
}

export const ROWS: readonly (readonly KeyCap[])[] = [
  [
    ...'1234567890'.split('').map((digit) => ({ code: `Digit${digit}`, label: digit })),
    { code: 'Minus', label: '-' },
    { code: 'Backspace', label: '⌫', width: 1.6 },
  ],
  ['QWERTYUIOP'].flatMap((row) => row.split('').map((letter) => ({ code: `Key${letter}`, label: letter }))),
  [
    ...'ASDFGHJKL'.split('').map((letter) => ({ code: `Key${letter}`, label: letter })),
    { code: 'Quote', label: "'" },
    { code: 'Enter', label: 'Enter', width: 1.8 },
  ],
  [
    { code: 'ShiftLeft', label: 'Shift', width: 1.9 },
    ...'ZXCVBNM'.split('').map((letter) => ({ code: `Key${letter}`, label: letter })),
    { code: 'Comma', label: ',' },
    { code: 'Period', label: '.' },
  ],
  [{ code: 'Space', label: '', width: 6.4 }],
]

/** Where a character is on a US board, and whether Shift is held for it. */
const SHIFTED: Record<string, string> = {
  '!': 'Digit1',
  '@': 'Digit2',
  '#': 'Digit3',
  $: 'Digit4',
  '%': 'Digit5',
  '^': 'Digit6',
  '&': 'Digit7',
  '*': 'Digit8',
  '(': 'Digit9',
  ')': 'Digit0',
  _: 'Minus',
  '"': 'Quote',
  '<': 'Comma',
  '>': 'Period',
}
const PLAIN: Record<string, string> = { ' ': 'Space', '-': 'Minus', "'": 'Quote', ',': 'Comma', '.': 'Period' }

export interface KeyHint {
  code: string
  /** Shift has to be held as well. */
  shift: boolean
}

/**
 * The key that types a character. Accents are dropped, since é is typed as e
 * where answers are folded. With folding on, case does not matter, so Shift
 * is never asked for. Null for a character the board has no key for.
 */
export function keyFor(char: string, folding: boolean): KeyHint | null {
  const base = char.normalize('NFD').replace(/\p{M}+/gu, '')
  if (/^[a-z]$/i.test(base)) return { code: `Key${base.toUpperCase()}`, shift: !folding && base !== base.toLowerCase() }
  if (/^[0-9]$/.test(base)) return { code: `Digit${base}`, shift: false }
  if (PLAIN[base]) return { code: PLAIN[base], shift: false }
  if (SHIFTED[base]) return { code: SHIFTED[base], shift: true }
  return null
}

export interface NextKeyInput {
  /** copy and fix show the answer; free is Cue or Recall, where the answer is not on screen. */
  mode: 'copy' | 'fix' | 'free'
  target: string
  buffer: string
  folding: boolean
  autoCheck: boolean
}

/**
 * The key to press next, shown only while the answer is on screen: in Copy,
 * and when retyping after a miss. In Cue and Recall it would give the answer
 * away, so there is none.
 */
export function nextKey({ mode, target, buffer, folding, autoCheck }: NextKeyInput): KeyHint | null {
  if (mode === 'free') return null
  const left = Array.from(target.slice(buffer.length))
  if (left.length === 0) return autoCheck ? null : { code: 'Enter', shift: false }
  for (const char of left) {
    const key = keyFor(char, folding)
    if (key) return key
    // A character with no key (©, ½) cannot be asked for. Folded answers skip it.
    if (!folding) return null
  }
  return null
}
