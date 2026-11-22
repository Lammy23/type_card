import { describe, expect, it } from 'vitest'
import { scheduler } from './testing.ts'
import type { Rating } from '../sets/types.ts'

const DAY0 = 20_000

describe('Scheduler: a new item', () => {
  it.each<Rating>(['again', 'hard', 'good'])('comes back the next day after a first grade of %s', (rating) => {
    const state = scheduler.grade(null, rating, DAY0)
    expect(state).toMatchObject({ due: DAY0 + 1, interval: 1, lastGraded: DAY0, reviews: 1 })
  })

  it('keeps the scheduler\'s own interval after a pre-test pass', () => {
    const state = scheduler.grade(null, 'easy', DAY0)
    expect(state.interval).toBeGreaterThan(7)
    expect(state.due).toBe(DAY0 + state.interval)
  })
})

describe('Scheduler: reviews', () => {
  const learned = scheduler.grade(null, 'good', DAY0)

  it('only ever schedules whole days, at least one ahead', () => {
    for (const rating of ['again', 'hard', 'good', 'easy'] as const) {
      const state = scheduler.grade(learned, rating, DAY0 + 1)
      expect(Number.isInteger(state.interval)).toBe(true)
      expect(state.interval).toBeGreaterThanOrEqual(1)
      expect(state.due).toBe(DAY0 + 1 + state.interval)
    }
  })

  it('brings a forgotten item back the next day', () => {
    expect(scheduler.grade(learned, 'again', DAY0 + 1).interval).toBe(1)
  })

  it('gives longer intervals for better grades', () => {
    const again = scheduler.grade(learned, 'again', DAY0 + 1).interval
    const hard = scheduler.grade(learned, 'hard', DAY0 + 1).interval
    const good = scheduler.grade(learned, 'good', DAY0 + 1).interval
    const easy = scheduler.grade(learned, 'easy', DAY0 + 1).interval
    expect(again).toBeLessThan(hard)
    expect(hard).toBeLessThan(good)
    expect(good).toBeLessThan(easy)
  })

  it('grows the interval as an item keeps being recalled on its due day', () => {
    let state = learned
    const intervals: number[] = []
    for (let i = 0; i < 4; i++) {
      state = scheduler.grade(state, 'good', state.due)
      intervals.push(state.interval)
    }
    expect(intervals).toEqual([...intervals].sort((a, b) => a - b))
    expect(intervals.at(-1)).toBeGreaterThan(21)
    expect(state.reviews).toBe(5)
  })

  it('gives the same schedule for the same history every time', () => {
    const a = scheduler.grade(scheduler.grade(null, 'good', DAY0), 'hard', DAY0 + 1)
    const b = scheduler.grade(scheduler.grade(null, 'good', DAY0), 'hard', DAY0 + 1)
    expect(a.due).toBe(b.due)
    expect(a.memory.stability).toBe(b.memory.stability)
  })
})

describe('Scheduler: chance of recall', () => {
  const state = scheduler.grade(scheduler.grade(null, 'good', DAY0), 'good', DAY0 + 1)

  it('is certain on the day of the review and falls from there', () => {
    expect(scheduler.retrievability(state, state.lastGraded)).toBeCloseTo(1)
    const soon = scheduler.retrievability(state, state.lastGraded + 2)
    const later = scheduler.retrievability(state, state.due + 60)
    expect(soon).toBeLessThan(1)
    expect(later).toBeLessThan(soon)
    expect(later).toBeGreaterThan(0)
  })

  it('is close to the 90% target on the due day', () => {
    expect(scheduler.retrievability(state, state.due)).toBeGreaterThan(0.87)
    expect(scheduler.retrievability(state, state.due)).toBeLessThan(0.93)
  })
})
