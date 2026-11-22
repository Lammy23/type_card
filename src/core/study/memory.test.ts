import { describe, expect, it } from 'vitest'
import { Memory, type UngradedAttempt } from './memory.ts'
import { deck, item, scheduler } from './testing.ts'

const flags = deck([item('jp', 'Japan'), item('fr', 'France')], { id: 'flags' })
const DAY0 = 20_000

/** An attempt on Japan, with the parts a test does not care about filled in. */
function attempt(overrides: Partial<UngradedAttempt>): UngradedAttempt {
  return {
    deckId: 'flags',
    itemId: 'jp',
    ts: 0,
    day: DAY0,
    mode: 'lesson',
    stage: 'recall',
    outcome: 'clean',
    typed: '',
    confusedWith: null,
    firstKeyMs: null,
    totalMs: 0,
    keystrokes: 0,
    backspaces: 0,
    ...overrides,
  }
}

const fresh = () => new Memory(scheduler, [flags])

describe('Memory: speedruns', () => {
  it('leaves a missed item ungraded when it has never been graded, and grades it otherwise', () => {
    const memory = fresh()
    // New to the person: a miss only says it needs a lesson.
    expect(memory.apply(attempt({ mode: 'speedrun', outcome: 'blank' }))).toBeNull()
    expect(memory.get('flags', 'jp')?.card).toBeNull()

    // Learned yesterday: today's speedrun is its review, hit or miss.
    memory.apply(attempt({ itemId: 'fr', mode: 'lesson' }))
    expect(memory.apply(attempt({ itemId: 'fr', mode: 'speedrun', outcome: 'wrong', day: DAY0 + 1 }))).toBe('again')
  })

  it('grades a clean answer on a new item Easy, as a pre-test would', () => {
    expect(fresh().apply(attempt({ mode: 'speedrun' }))).toBe('easy')
  })

  it('is practice for an item already graded today', () => {
    const memory = fresh()
    memory.apply(attempt({ mode: 'review' }))
    expect(memory.apply(attempt({ mode: 'speedrun', outcome: 'wrong' }))).toBeNull()
  })
})

describe('Memory: what is graded', () => {
  it('knows nothing about an item with no attempts', () => {
    expect(fresh().get('flags', 'jp')).toBeUndefined()
  })

  it('never grades Copy or Cue', () => {
    const memory = fresh()
    expect(memory.apply(attempt({ stage: 'copy' }))).toBeNull()
    expect(memory.apply(attempt({ stage: 'cue' }))).toBeNull()
    expect(memory.get('flags', 'jp')).toMatchObject({ shown: true, card: null })
  })

  it('grades the first Recall of a lesson and schedules it for the next day', () => {
    const memory = fresh()
    memory.apply(attempt({ stage: 'copy' }))
    memory.apply(attempt({ stage: 'cue' }))
    expect(memory.apply(attempt({}))).toBe('good')
    expect(memory.get('flags', 'jp')).toMatchObject({ learnedDay: DAY0, card: { due: DAY0 + 1, lastGraded: DAY0 } })
  })

  it('caps the day\'s grade at Hard after a miss in Cue', () => {
    const memory = fresh()
    memory.apply(attempt({ stage: 'cue', outcome: 'blank' }))
    expect(memory.apply(attempt({}))).toBe('hard')
  })

  it('forgets a Cue miss once the day is over', () => {
    const memory = fresh()
    memory.apply(attempt({ stage: 'cue', outcome: 'blank' }))
    expect(memory.apply(attempt({ day: DAY0 + 1 }))).toBe('good')
  })

  it('treats later Recall attempts the same day as practice', () => {
    const memory = fresh()
    memory.apply(attempt({ stage: 'copy' }))
    expect(memory.apply(attempt({ outcome: 'wrong' }))).toBe('again')
    const after = memory.get('flags', 'jp')?.card
    expect(memory.apply(attempt({}))).toBeNull()
    expect(memory.apply(attempt({ mode: 'review' }))).toBeNull()
    expect(memory.get('flags', 'jp')?.card).toBe(after)
  })

  it('grades again on a later day', () => {
    const memory = fresh()
    memory.apply(attempt({ stage: 'copy' }))
    memory.apply(attempt({}))
    expect(memory.apply(attempt({ day: DAY0 + 1, mode: 'review' }))).toBe('good')
    expect(memory.get('flags', 'jp')?.card).toMatchObject({ lastGraded: DAY0 + 1, reviews: 2 })
  })

  it('ignores an attempt dated before the last grade', () => {
    const memory = fresh()
    memory.apply(attempt({ day: DAY0 + 5, mode: 'pretest' }))
    expect(memory.apply(attempt({ day: DAY0 + 2, mode: 'review' }))).toBeNull()
  })

  it('uses the set\'s rule for a near miss', () => {
    const strict = new Memory(scheduler, [{ ...flags, nearMiss: 'again' }])
    strict.apply(attempt({ stage: 'copy' }))
    expect(strict.apply(attempt({ outcome: 'near' }))).toBe('again')

    const lenient = fresh()
    lenient.apply(attempt({ stage: 'copy' }))
    expect(lenient.apply(attempt({ outcome: 'near' }))).toBe('hard')
  })
})

describe('Memory: pre-tests', () => {
  it('grades a cold clean answer Easy and does not count it as a lesson', () => {
    const memory = fresh()
    expect(memory.apply(attempt({ mode: 'pretest' }))).toBe('easy')
    const known = memory.get('flags', 'jp')
    expect(known?.learnedDay).toBeNull()
    expect(known?.card?.interval).toBeGreaterThan(7)
    expect(memory.learnedOn(DAY0)).toBe(0)
  })

  it('does not grade a cold miss, so a lesson the same day still can', () => {
    const memory = fresh()
    expect(memory.apply(attempt({ mode: 'pretest', outcome: 'blank' }))).toBeNull()
    expect(memory.get('flags', 'jp')).toMatchObject({ shown: true, card: null })

    memory.apply(attempt({ stage: 'copy' }))
    memory.apply(attempt({ stage: 'cue' }))
    expect(memory.apply(attempt({}))).toBe('good')
  })

  it('only gives Easy when the answer was never shown', () => {
    const memory = fresh()
    memory.apply(attempt({ stage: 'copy' }))
    expect(memory.apply(attempt({ mode: 'pretest' }))).toBe('good')
  })
})

describe('Memory: counting and replay', () => {
  it('counts the items first learned in a lesson on a day', () => {
    const memory = fresh()
    memory.apply(attempt({}))
    memory.apply(attempt({ itemId: 'fr' }))
    memory.apply(attempt({ itemId: 'fr', day: DAY0 + 1, mode: 'review' }))
    expect(memory.learnedOn(DAY0)).toBe(2)
    expect(memory.learnedOn(DAY0 + 1)).toBe(0)
  })

  it('keeps sets apart when item ids are the same', () => {
    const memory = fresh()
    memory.apply(attempt({ deckId: 'other' }))
    expect(memory.get('flags', 'jp')).toBeUndefined()
    expect(memory.get('other', 'jp')?.card).not.toBeNull()
  })

  it('rebuilds the same progress from the log', () => {
    const log = [
      attempt({ stage: 'copy' }),
      attempt({ stage: 'cue', outcome: 'near' }),
      attempt({ outcome: 'clean' }),
      attempt({ itemId: 'fr', mode: 'pretest' }),
      attempt({ day: DAY0 + 1, mode: 'review', outcome: 'wrong' }),
      attempt({ day: DAY0 + 1, mode: 'review' }),
      attempt({ day: DAY0 + 2, mode: 'review' }),
    ]
    const live = fresh()
    const ratings = log.map((entry) => live.apply(entry))
    expect(ratings).toEqual([null, null, 'hard', 'easy', 'again', null, 'good'])

    const replayed = Memory.replay(scheduler, [flags], log)
    expect(replayed.get('flags', 'jp')).toEqual(live.get('flags', 'jp'))
    expect(replayed.get('flags', 'fr')).toEqual(live.get('flags', 'fr'))
  })
})
