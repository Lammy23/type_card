import { describe, expect, it } from 'vitest'
import { lessonPlan } from '../../core/study/today.ts'
import { deck, freshProgress, item } from '../../core/study/testing.ts'
import { allAnswers, applyOptions, defaultLessonSize, defaultNewOrder, originalOf } from './study.ts'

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

describe('the order of new items', () => {
  it('follows the choice made for the set, and goes back to the file\'s default', () => {
    const set = deck([item('a'), item('b')], { newOrder: 'random' })
    expect(defaultNewOrder(set)).toBe('random')
    applyOptions(set, { newOrder: 'set' })
    expect(set.newOrder).toBe('set')
    expect(defaultNewOrder(set)).toBe('random')
    applyOptions(set, {})
    expect(set.newOrder).toBe('random')
  })
})

describe('a question edited in the app', () => {
  it('is laid over the files, then the turned-off answers over that, and can be taken away', () => {
    const set = deck([{ ...item('ba', 'Bosnia and Herzegovina', 'Bosnia'), explain: 'Two regions.' }])
    const [ba] = set.items
    applyOptions(set, {
      edits: { ba: { answers: ['Bosnia and Herzegovina', 'Bosnia', 'BiH'], explain: null, clue: 'Balkans' } },
      turnedOff: { ba: ['Bosnia'] },
    })
    expect(ba.answers).toEqual(['Bosnia and Herzegovina', 'BiH'])
    expect(allAnswers(ba)).toEqual(['Bosnia and Herzegovina', 'Bosnia', 'BiH'])
    expect(ba.clue).toBe('Balkans')
    expect(ba.explain).toBeUndefined()
    expect(originalOf(ba)).toMatchObject({ answers: ['Bosnia and Herzegovina', 'Bosnia'], explain: 'Two regions.' })

    applyOptions(set, {})
    expect(ba.answers).toEqual(['Bosnia and Herzegovina', 'Bosnia'])
    expect(ba.clue).toBeUndefined()
    expect(ba.explain).toBe('Two regions.')
  })

  it('changes the prompt of a text question', () => {
    const set = deck([item('au', 'gold')])
    applyOptions(set, { edits: { au: { src: 'Au (79)' } } })
    expect(set.items[0].prompt).toEqual({ type: 'text', src: 'Au (79)' })
    applyOptions(set, {})
    expect(set.items[0].prompt).toEqual({ type: 'text', src: 'au' })
  })
})

describe('a set\'s turned-off answers', () => {
  it('stops accepting them, never the first answer, and takes them back when turned on', () => {
    const bosnia = item('ba', 'Bosnia and Herzegovina', 'Bosnia')
    const set = deck([bosnia, item('gb', 'United Kingdom', 'UK', 'Britain')])
    applyOptions(set, { turnedOff: { ba: ['Bosnia', 'Bosnia and Herzegovina'], gb: ['UK'] } })
    expect(set.items[0].answers).toEqual(['Bosnia and Herzegovina'])
    expect(set.items[1].answers).toEqual(['United Kingdom', 'Britain'])
    expect(allAnswers(set.items[1])).toEqual(['United Kingdom', 'UK', 'Britain'])

    applyOptions(set, {})
    expect(set.items[0].answers).toEqual(['Bosnia and Herzegovina', 'Bosnia'])
    expect(set.items[1].answers).toEqual(['United Kingdom', 'UK', 'Britain'])
  })
})
