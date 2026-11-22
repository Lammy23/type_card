import { describe, expect, it } from 'vitest'
import { rate, type GradeContext } from './grading.ts'

const studied: GradeContext = { cold: false, cueMissToday: false, nearMiss: 'hard' }

describe('rate: from what happened in Recall to a grade', () => {
  it('grades a match on an item never shown as Easy', () => {
    expect(rate('clean', { ...studied, cold: true })).toBe('easy')
  })

  it('grades a match as Good', () => {
    expect(rate('clean', studied)).toBe('good')
  })

  it('grades a match after a miss in Cue the same day as Hard', () => {
    expect(rate('clean', { ...studied, cueMissToday: true })).toBe('hard')
  })

  it('grades a near miss as Hard, or Again if the set says so', () => {
    expect(rate('near', studied)).toBe('hard')
    expect(rate('near', { ...studied, nearMiss: 'again' })).toBe('again')
  })

  it('grades wrong text, a mix-up and not knowing as Again', () => {
    expect(rate('wrong', studied)).toBe('again')
    expect(rate('confusion', studied)).toBe('again')
    expect(rate('blank', studied)).toBe('again')
  })

  it('never grades a miss above Hard, even cold', () => {
    expect(rate('near', { ...studied, cold: true })).toBe('hard')
    expect(rate('blank', { ...studied, cold: true })).toBe('again')
  })
})
