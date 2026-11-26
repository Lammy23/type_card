import { describe, expect, it } from 'vitest'
import { nextLine } from '../lammy-kit/ContextMenu.tsx'

const lines = [{}, { disabled: 'not here' }, {}, {}]

describe('walking a menu with the arrows', () => {
  it('steps over a line that cannot be chosen', () => {
    expect(nextLine(lines, 0, 1)).toBe(2)
    expect(nextLine(lines, 2, -1)).toBe(0)
  })

  it('goes round from the last line to the first and back', () => {
    expect(nextLine(lines, 3, 1)).toBe(0)
    expect(nextLine(lines, 0, -1)).toBe(3)
  })

  it('starts on the first line that can be chosen', () => {
    expect(nextLine([{ disabled: 'no' }, {}], -1, 1)).toBe(1)
  })

  it('stays put when nothing can be chosen', () => {
    expect(nextLine([{ disabled: 'no' }], 0, 1)).toBe(0)
  })
})
