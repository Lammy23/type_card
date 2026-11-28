import { beforeAll, describe, expect, it, vi } from 'vitest'

/**
 * Which keys step, and which are typed, in the fields the keyboard walks
 * through. Plain Node has no DOM, so the few element classes the rules look at
 * are stood in for here; the real thing is checked in the browser.
 */
class FakeElement {
  dataset: Record<string, string> = {}
}
class FakeInput extends FakeElement {
  type: string
  inputMode: string
  constructor(type = 'text', inputMode = '') {
    super()
    this.type = type
    this.inputMode = inputMode
  }
}
class FakeTextArea extends FakeElement {}

beforeAll(() => {
  vi.stubGlobal('HTMLElement', FakeElement)
  vi.stubGlobal('HTMLInputElement', FakeInput)
  vi.stubGlobal('HTMLTextAreaElement', FakeTextArea)
})

const press = (key: string, target: unknown, mods: { ctrlKey?: boolean } = {}) => ({ key, target: target as EventTarget, ctrlKey: false, metaKey: false, altKey: false, ...mods })
const load = () => import('../../lammy-kit/arrow-nav.ts')

describe('stepping through fields', () => {
  it('steps on J and K in a number field, and never types them', async () => {
    const { stepOf } = await load()
    const number = new FakeInput('text', 'numeric')
    expect(stepOf(press('j', number))).toBe(1)
    expect(stepOf(press('J', number))).toBe(1)
    expect(stepOf(press('k', number))).toBe(-1)
  })

  it('steps on J and K in a text field the keys walked into, and types in one being edited', async () => {
    const { stepOf, markResting } = await load()
    const field = new FakeInput('text')
    expect(stepOf(press('j', field))).toBe(0)
    markResting(field as unknown as Element)
    expect(stepOf(press('j', field))).toBe(1)
    expect(stepOf(press('k', field))).toBe(-1)
    delete field.dataset.resting
    expect(stepOf(press('k', field))).toBe(0)
  })

  it('steps on the arrows in any field, and on J and K outside one', async () => {
    const { stepOf } = await load()
    expect(stepOf(press('ArrowDown', new FakeInput('text')))).toBe(1)
    expect(stepOf(press('ArrowUp', new FakeTextArea()))).toBe(-1)
    expect(stepOf(press('j', new FakeElement()))).toBe(1)
    expect(stepOf(press('j', new FakeInput('checkbox')))).toBe(1)
    expect(stepOf(press('j', new FakeElement(), { ctrlKey: true }))).toBe(0)
  })

  it('leaves buttons and sliders unmarked', async () => {
    const { markResting, isResting } = await load()
    const slider = new FakeInput('range')
    markResting(slider as unknown as Element)
    expect(isResting(slider as unknown as EventTarget)).toBe(false)
  })
})

describe('starting to type in a resting field', () => {
  it('begins only on Enter; letters and F2 leave the field resting', async () => {
    const { restingKey } = await load()
    expect(restingKey('Enter', {})).toBe('begin')
    for (const key of ['F2', 'a', '5', 'Backspace', 'Delete', 'Process']) expect(restingKey(key, {})).toBe('rest')
    expect(restingKey('Enter', { ctrl: true })).toBe('rest')
    expect(restingKey('Enter', { meta: true })).toBe('rest')
    expect(restingKey('Enter', { alt: true })).toBe('rest')
  })

  it('rests through J and K, held or not, the arrows, Tab and chords', async () => {
    const { restingKey } = await load()
    for (const key of ['j', 'J', 'k', 'K', 'ArrowDown', 'ArrowUp', 'Tab', 'Escape', 'Shift']) expect(restingKey(key, {})).toBe('rest')
    expect(restingKey('v', { ctrl: true })).toBe('rest')
  })

  it('treats a field with no resting mark as editing', async () => {
    const { isEditing, isTyping } = await load()
    const field = new FakeInput('text')
    expect(isTyping(field as unknown as EventTarget)).toBe(true)
    expect(isEditing(field as unknown as EventTarget)).toBe(true)
    const number = new FakeInput('text', 'numeric')
    expect(isTyping(number as unknown as EventTarget)).toBe(false)
    expect(isEditing(number as unknown as EventTarget)).toBe(true)
  })
})
