import { describe, expect, it } from 'vitest'
import { chordOf, describe as describeKey, problemWith, resolveShortcuts } from './shortcuts.ts'

type Mods = Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>>
const press = (key: string, mods: Mods = {}) => ({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods })

describe('shortcut chords', () => {
  it('writes modifiers first and letters in capitals', () => {
    expect(chordOf(press('m', { ctrlKey: true }))).toBe('Ctrl+M')
    expect(chordOf(press('M', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+M')
    expect(chordOf(press('ArrowLeft'))).toBe('ArrowLeft')
    expect(chordOf(press('End', { altKey: true }))).toBe('Alt+End')
  })

  it('ignores a modifier pressed on its own', () => {
    expect(chordOf(press('Control', { ctrlKey: true }))).toBeNull()
  })

  it('shows arrows as arrows', () => {
    expect(describeKey('ArrowLeft')).toBe('←')
    expect(describeKey('Ctrl+M')).toBe('Ctrl+M')
  })

  it('uses the fallbacks for anything not reassigned', () => {
    expect(resolveShortcuts({ back: 'Ctrl+ArrowLeft' })).toEqual({
      edit: 'Ctrl+M',
      back: 'Ctrl+ArrowLeft',
      forward: 'ArrowRight',
      current: 'End',
      compare: 'ArrowUp',
    })
  })
})

describe('which chords can be shortcuts', () => {
  const now = resolveShortcuts({})

  it('refuses a key that types into answers', () => {
    expect(problemWith('M', 'edit', now)).toMatch(/Ctrl or Alt/)
    expect(problemWith('Shift+M', 'edit', now)).toMatch(/Ctrl or Alt/)
    expect(problemWith('Ctrl+M', 'edit', now)).toBeNull()
  })

  it('refuses keys that already do something fixed', () => {
    expect(problemWith('Escape', 'edit', now)).toMatch(/fixed/)
    expect(problemWith('Enter', 'back', now)).toMatch(/fixed/)
    expect(problemWith('F2', 'back', now)).toMatch(/fixed/)
  })

  it('keeps the keys that open the list of keys, quit a session and toggle the sidebar', () => {
    expect(chordOf(press('/', { ctrlKey: true }))).toBe('Ctrl+/')
    expect(chordOf(press('?', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+?')
    for (const chord of ['F1', 'Ctrl+/', 'Ctrl+?', 'Ctrl+Q', 'Ctrl+B']) expect(problemWith(chord, 'edit', now)).toMatch(/fixed/)
  })

  it('refuses a chord another shortcut has', () => {
    expect(problemWith('End', 'edit', now)).toMatch(/Back to the question/)
    expect(problemWith('End', 'current', now)).toBeNull()
  })

  it('accepts keys that type nothing', () => {
    expect(problemWith('Home', 'current', now)).toBeNull()
    expect(problemWith('F8', 'edit', now)).toBeNull()
  })
})
