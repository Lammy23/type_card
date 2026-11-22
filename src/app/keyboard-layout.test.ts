import { describe, expect, it } from 'vitest'
import { keyFor, nextKey, ROWS } from './keyboard-layout.ts'

describe('the key for a character', () => {
  it('finds letters, digits and the punctuation answers use', () => {
    expect(keyFor('m', true)).toEqual({ code: 'KeyM', shift: false })
    expect(keyFor('7', true)).toEqual({ code: 'Digit7', shift: false })
    expect(keyFor(' ', true)).toEqual({ code: 'Space', shift: false })
    expect(keyFor("'", true)).toEqual({ code: 'Quote', shift: false })
    expect(keyFor('-', true)).toEqual({ code: 'Minus', shift: false })
  })

  it('asks for Shift only where case counts', () => {
    expect(keyFor('M', true)).toEqual({ code: 'KeyM', shift: false })
    expect(keyFor('M', false)).toEqual({ code: 'KeyM', shift: true })
    expect(keyFor('&', true)).toEqual({ code: 'Digit7', shift: true })
  })

  it('types an accented letter with its plain key', () => {
    expect(keyFor('é', true)).toEqual({ code: 'KeyE', shift: false })
    expect(keyFor('Ô', true)).toEqual({ code: 'KeyO', shift: false })
  })

  it('has no key for a character the board cannot type', () => {
    expect(keyFor('½', true)).toBeNull()
  })

  it('shows every key it can ask for', () => {
    const shown = new Set(ROWS.flat().map((cap) => cap.code))
    for (const char of "abcdefghijklmnopqrstuvwxyz0123456789 -',.") {
      expect(shown.has(keyFor(char, true)!.code), char).toBe(true)
    }
  })
})

describe('the next key', () => {
  const copy = { mode: 'copy' as const, folding: true, autoCheck: true }

  it('is the next letter of the answer while it is on screen', () => {
    expect(nextKey({ ...copy, target: 'Mali', buffer: '' })).toEqual({ code: 'KeyM', shift: false })
    expect(nextKey({ ...copy, target: 'Mali', buffer: 'Mal' })).toEqual({ code: 'KeyI', shift: false })
    expect(nextKey({ ...copy, mode: 'fix', target: 'Chad', buffer: 'C' })).toEqual({ code: 'KeyH', shift: false })
  })

  it('is never shown in Cue or Recall, where it would give the answer away', () => {
    expect(nextKey({ ...copy, mode: 'free', target: 'Mali', buffer: '' })).toBeNull()
  })

  it('shows a space or punctuation the answer has next', () => {
    expect(nextKey({ ...copy, target: "Côte d'Ivoire", buffer: 'Côte' })).toEqual({ code: 'Space', shift: false })
    expect(nextKey({ ...copy, target: "Côte d'Ivoire", buffer: 'Côte d' })).toEqual({ code: 'Quote', shift: false })
  })

  it('is Enter once the answer is typed in full, if Enter is what moves on', () => {
    expect(nextKey({ ...copy, target: 'Mali', buffer: 'Mali' })).toBeNull()
    expect(nextKey({ ...copy, autoCheck: false, target: 'Mali', buffer: 'Mali' })).toEqual({ code: 'Enter', shift: false })
  })

  it('skips a character with no key when answers are folded', () => {
    expect(nextKey({ ...copy, target: 'a½b', buffer: 'a' })).toEqual({ code: 'KeyB', shift: false })
    expect(nextKey({ ...copy, folding: false, target: 'a½b', buffer: 'a' })).toBeNull()
  })
})
