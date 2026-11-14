import { describe, expect, it } from 'vitest'
import { lessonPlan } from '../core/today.ts'
import { deck, freshProgress, item } from '../core/testing.ts'
import { applyOptions, defaultLessonSize } from './study.ts'

describe('a set\'s lesson size', () => {
  const set = () => deck(Array.from({ length: 20 }, (_, i) => item(`i${i}`, `word${String.fromCharCode(97 + i)}`)))

  it('follows the choice made for the set, and goes back to the file\'s default', () => {
    const flags = set()
    const { progress } = freshProgress([flags])
    applyOptions(flags, { lessonSize: 5 })
    expect(flags.lessonSize).toBe(5)
    expect(defaultLessonSize(flags)).toBe(8)
    expect(lessonPlan(flags, progress.memory, 0).segments[0].cards).toHaveLength(5)

    applyOptions(flags, {})
    expect(flags.lessonSize).toBe(8)
    expect(lessonPlan(flags, progress.memory, 0).segments[0].cards).toHaveLength(8)
  })
})
