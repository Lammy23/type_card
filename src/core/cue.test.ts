import { describe, expect, it } from 'vitest'
import { cueHint } from './cue.ts'

describe('cueHint', () => {
  it('gives the first letter and the length', () => {
    expect(cueHint('Mali', 0)).toBe('M···')
    expect(cueHint('56', 0)).toBe('5·')
  })

  it('shows spaces and punctuation so the shape is visible', () => {
    expect(cueHint("Côte d'Ivoire", 0)).toBe("C··· ·'······")
    expect(cueHint('¿Qué?', 0)).toBe('¿Q··?')
  })

  it('shrinks as text is typed, without giving the first letter again', () => {
    expect(cueHint('Mali', 1)).toBe('···')
    expect(cueHint('Mali', 3)).toBe('·')
  })

  it('is empty once the text is as long as the answer', () => {
    expect(cueHint('Mali', 4)).toBe('')
    expect(cueHint('Mali', 9)).toBe('')
  })
})
