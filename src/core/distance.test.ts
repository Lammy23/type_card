import { describe, expect, it } from 'vitest'
import { editDistance, nearSlack } from './distance.ts'

describe('editDistance', () => {
  it('is zero for identical text', () => {
    expect(editDistance('occipital', 'occipital')).toBe(0)
  })

  it('counts a missing, extra or wrong letter as one edit', () => {
    expect(editDistance('ocipital', 'occipital')).toBe(1)
    expect(editDistance('occcipital', 'occipital')).toBe(1)
    expect(editDistance('occipetal', 'occipital')).toBe(1)
  })

  it('counts two swapped neighbours as one edit', () => {
    expect(editDistance('recieve', 'receive')).toBe(1)
    expect(editDistance('ab', 'ba')).toBe(1)
  })

  it('adds up separate edits', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3)
    expect(editDistance('', 'gold')).toBe(4)
    expect(editDistance('gold', '')).toBe(4)
  })
})

describe('nearSlack', () => {
  it('allows no slips in very short answers', () => {
    expect(nearSlack(2)).toBe(0)
    expect(nearSlack(3)).toBe(0)
  })

  it('allows one edit up to 8 letters and two from 9', () => {
    expect(nearSlack(4)).toBe(1)
    expect(nearSlack(8)).toBe(1)
    expect(nearSlack(9)).toBe(2)
    expect(nearSlack(20)).toBe(2)
  })
})
