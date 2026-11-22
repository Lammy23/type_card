import { describe, expect, it } from 'vitest'
import { getSettings, updateSettings, ZOOM_LEVELS } from '../../settings.ts'
import { problemWith, resolveShortcuts } from '../../shortcuts.ts'
import { resetZoom, zoomBy, zoomKey } from './zoom.ts'

const press = (key: string, code: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = { ctrlKey: true }) => ({
  key,
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
})

describe('zoom keys', () => {
  it('zooms in on Ctrl+= and Ctrl++, from the row of digits or the number pad', () => {
    expect(zoomKey(press('=', 'Equal'))).toBe('in')
    expect(zoomKey(press('+', 'Equal'))).toBe('in')
    expect(zoomKey(press('+', 'NumpadAdd'))).toBe('in')
  })

  it('zooms out on Ctrl+-, and back to 100% on Ctrl+0', () => {
    expect(zoomKey(press('-', 'Minus'))).toBe('out')
    expect(zoomKey(press('-', 'NumpadSubtract'))).toBe('out')
    expect(zoomKey(press('0', 'Digit0'))).toBe('reset')
    expect(zoomKey(press('0', 'Numpad0'))).toBe('reset')
  })

  it('leaves the same keys alone without Ctrl, so they can be typed', () => {
    expect(zoomKey(press('=', 'Equal', {}))).toBeNull()
    expect(zoomKey(press('-', 'Minus', {}))).toBeNull()
    expect(zoomKey(press('0', 'Digit0', { ctrlKey: true, altKey: true }))).toBeNull()
  })

  it('cannot be taken for a shortcut', () => {
    const keys = resolveShortcuts({})
    for (const chord of ['Ctrl+=', 'Ctrl+-', 'Ctrl+0']) expect(problemWith(chord, 'edit', keys)).toMatch(/fixed/)
  })
})

describe('zoom steps', () => {
  it('steps through the levels and stops at the ends', () => {
    resetZoom()
    zoomBy(1)
    expect(getSettings().zoom).toBe(110)
    zoomBy(-1)
    zoomBy(-1)
    expect(getSettings().zoom).toBe(90)
    for (let i = 0; i < 20; i++) zoomBy(1)
    expect(getSettings().zoom).toBe(ZOOM_LEVELS.at(-1))
    for (let i = 0; i < 20; i++) zoomBy(-1)
    expect(getSettings().zoom).toBe(ZOOM_LEVELS[0])
    resetZoom()
    expect(getSettings().zoom).toBe(100)
  })

  it('finds its way back onto the levels from a zoom that is not one of them', () => {
    updateSettings({ zoom: 103 })
    zoomBy(1)
    expect(getSettings().zoom).toBe(110)
    resetZoom()
  })
})
