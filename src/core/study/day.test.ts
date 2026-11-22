import { describe, expect, it } from 'vitest'
import { dateOfDay, dayOf } from './day.ts'

const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime()

describe('dayOf', () => {
  it('gives every moment of a day the same number', () => {
    expect(dayOf(at(14, 9))).toBe(dayOf(at(14, 23, 59)))
  })

  it('goes up by one from one day to the next', () => {
    expect(dayOf(at(15, 9))).toBe(dayOf(at(14, 9)) + 1)
    expect(dayOf(new Date(2026, 11, 1, 9).getTime())).toBe(dayOf(at(30, 9)) + 1)
  })

  it('rolls over at 04:00, so a late session stays in one day', () => {
    expect(dayOf(at(15, 3, 59))).toBe(dayOf(at(14, 22)))
    expect(dayOf(at(15, 4, 0))).toBe(dayOf(at(14, 22)) + 1)
  })

  it('counts a whole year of days', () => {
    expect(dayOf(new Date(2027, 10, 14, 9).getTime()) - dayOf(at(14, 9))).toBe(365)
  })
})

describe('dateOfDay', () => {
  it('spaces consecutive days exactly 24 hours apart', () => {
    expect(dateOfDay(101).getTime() - dateOfDay(100).getTime()).toBe(24 * 3_600_000)
  })
})
