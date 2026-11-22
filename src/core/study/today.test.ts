import { describe, expect, it } from 'vitest'
import { dayOf } from './day.ts'
import { Memory } from './memory.ts'
import { Session } from './session.ts'
import { answer, answerAll, DAY, deck, freshProgress, HOUR, item, morningClock, playing, scheduler, seededRng } from './testing.ts'
import { lessonPlan, MASTERED_INTERVAL, NEW_PER_DAY, newItemsLeft, pretestPlan, reviewPlan, statusOf } from './today.ts'

const names = ['Mali', 'Chad', 'Peru', 'Fiji', 'Togo', 'Oman', 'Cuba', 'Laos', 'Iran', 'Iraq', 'Niue', 'Guam']
const flags = deck(names.map((name) => item(name.toLowerCase(), name)), { id: 'flags' })
const tables = deck([item('2x3', '6'), item('2x4', '8')], { id: 'tables', mixups: 'enter' })

function setup() {
  const clock = morningClock()
  const { progress, saved } = freshProgress([flags, tables])
  const today = () => dayOf(clock.now())
  const run = (plan: ReturnType<typeof lessonPlan>) => {
    const session = new Session(plan, { recorder: progress, now: clock.now })
    answerAll(session, clock)
    return session
  }
  return { clock, progress, saved, memory: progress.memory, today, run }
}

describe('a set that has not been started', () => {
  it('is all new, with nothing due', () => {
    const { memory, today } = setup()
    const status = statusOf(flags, memory, today())
    expect(status.fresh).toHaveLength(12)
    expect(status.untested).toHaveLength(12)
    expect(status).toMatchObject({ due: [], learned: 0, mastered: 0 })
  })

  it('takes any 8 new items at random when the set asks for that', () => {
    const { memory, today } = setup()
    const random = { ...flags, newOrder: 'random' as const }
    const ids = (seed: number) => lessonPlan(random, memory, today(), seededRng(seed)).segments[0].cards.map((card) => card.item.id)
    expect(ids(1)).toHaveLength(8)
    expect(new Set(ids(1)).size).toBe(8)
    expect(ids(1)).not.toEqual(['mali', 'chad', 'peru', 'fiji', 'togo', 'oman', 'cuba', 'laos'])
    expect(ids(1)).not.toEqual(ids(2))
    // Only new items are ever taken.
    expect(ids(1).every((id) => flags.items.some((it) => it.id === id))).toBe(true)
  })

  it('takes only what is still new, at random as in order', () => {
    const { memory, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    const random = { ...flags, newOrder: 'random' as const }
    const ids = lessonPlan(random, memory, today(), seededRng(3)).segments[0].cards.map((card) => card.item.id)
    expect(ids.sort()).toEqual(['guam', 'iran', 'iraq', 'niue'])
  })

  it('offers its first 8 items as the next lesson, in the set\'s order', () => {
    const { memory, today } = setup()
    const plan = lessonPlan(flags, memory, today(), seededRng(1))
    expect(plan).toMatchObject({ kind: 'lesson', returnMisses: true })
    expect(plan.segments.map((segment) => segment.stage)).toEqual(['copy', 'cue', 'recall'])
    expect(plan.segments[0].cards.map((card) => card.item.id)).toEqual(
      ['mali', 'chad', 'peru', 'fiji', 'togo', 'oman', 'cuba', 'laos'],
    )
  })
})

describe('items return on their due day', () => {
  it('holds a lesson back until the next day, then asks for all of it', () => {
    const { clock, memory, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))

    expect(statusOf(flags, memory, today())).toMatchObject({ learned: 8, due: [] })
    expect(statusOf(flags, memory, today()).fresh.map((it) => it.id)).toEqual(['iran', 'iraq', 'niue', 'guam'])
    expect(reviewPlan([flags, tables], memory, today()).segments[0].cards).toEqual([])

    clock.advance(DAY)
    expect(statusOf(flags, memory, today()).due).toHaveLength(8)
    const plan = reviewPlan([flags, tables], memory, today(), seededRng(2))
    expect(plan).toMatchObject({ kind: 'review', returnMisses: true })
    expect(plan.segments).toHaveLength(1)
    expect(plan.segments[0].stage).toBe('recall')
    expect(plan.segments[0].cards).toHaveLength(8)
  })

  it('does not ask again the day after a review, and does on the day the scheduler set', () => {
    const { clock, memory, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    clock.advance(DAY)
    run(reviewPlan([flags], memory, today(), seededRng(2)))

    const dueDay = memory.get('flags', 'mali')!.card!.due
    expect(dueDay).toBeGreaterThan(today() + 1)

    clock.advance(DAY)
    expect(statusOf(flags, memory, today()).due).toEqual([])

    clock.advance((dueDay - today() - 1) * DAY)
    expect(statusOf(flags, memory, today()).due).toEqual([])
    clock.advance(DAY)
    expect(today()).toBe(dueDay)
    expect(statusOf(flags, memory, today()).due).toHaveLength(8)
  })

  it('keeps an item due until it is reviewed, however late', () => {
    const { clock, memory, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    clock.advance(40 * DAY)
    expect(statusOf(flags, memory, today()).due).toHaveLength(8)
  })

  it('counts a session that runs past midnight as the same day', () => {
    const { clock, memory, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    const lessonDay = today()

    // 09:00 plus 18 hours is 03:00 the next morning: still the same study day.
    clock.advance(18 * HOUR - 60_000)
    expect(today()).toBe(lessonDay)
    expect(statusOf(flags, memory, today()).due).toEqual([])
    // Past 04:00 the new day begins.
    clock.advance(2 * HOUR)
    expect(today()).toBe(lessonDay + 1)
    expect(statusOf(flags, memory, today()).due).toHaveLength(8)
  })

  it('shuffles due items from every set into one review', () => {
    const { clock, memory, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    run(lessonPlan(tables, memory, today(), seededRng(1)))
    clock.advance(DAY)

    const cards = reviewPlan([flags, tables], memory, today(), seededRng(3)).segments[0].cards
    expect(cards).toHaveLength(10)
    const sets = cards.map((card) => card.deck.id)
    expect(sets.filter((id) => id === 'tables')).toHaveLength(2)
    // The two sets are mixed together, not played one after the other.
    expect(sets.join()).not.toBe([...sets].sort().join())
  })
})

describe('progress survives a restart', () => {
  it('rebuilds the same schedule from the saved log', () => {
    const { clock, memory, saved, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    clock.advance(DAY)
    run(reviewPlan([flags], memory, today(), seededRng(2)))

    // What a restart does: read the log back and replay it.
    const stored = JSON.parse(JSON.stringify(saved))
    const restored = Memory.replay(scheduler, [flags, tables], stored)

    for (const it of flags.items) {
      expect(restored.get('flags', it.id)).toEqual(memory.get('flags', it.id))
    }
    const later = today() + 30
    expect(statusOf(flags, restored, later)).toEqual(statusOf(flags, memory, later))
  })
})

describe('the daily limit on new items', () => {
  it('starts at 16 and goes down as lessons are learned', () => {
    const { memory, today, run } = setup()
    expect(newItemsLeft(memory, today())).toBe(NEW_PER_DAY)
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    expect(newItemsLeft(memory, today())).toBe(8)
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    run(lessonPlan(tables, memory, today(), seededRng(1)))
    expect(newItemsLeft(memory, today())).toBe(2)
  })

  it('is the number the person set, where they set one', () => {
    const { memory, today, run } = setup()
    expect(newItemsLeft(memory, today(), 24)).toBe(24)
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    expect(newItemsLeft(memory, today(), 24)).toBe(16)
    // A limit below what has been learned already leaves nothing, not less than nothing.
    expect(newItemsLeft(memory, today(), 5)).toBe(0)
  })

  it('is back to 16 the next day', () => {
    const { clock, memory, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    clock.advance(DAY)
    expect(newItemsLeft(memory, today())).toBe(NEW_PER_DAY)
  })

  it('never goes below zero', () => {
    const big = deck(Array.from({ length: 24 }, (_, i) => item(`n${i}`, `word${String.fromCharCode(97 + i)}`)), { id: 'big' })
    const clock = morningClock()
    const { progress } = freshProgress([big])
    for (let i = 0; i < 3; i++) {
      const session = new Session(lessonPlan(big, progress.memory, dayOf(clock.now()), seededRng(i)), { recorder: progress, now: clock.now })
      answerAll(session, clock)
    }
    expect(newItemsLeft(progress.memory, dayOf(clock.now()))).toBe(0)
  })
})

describe('pre-test', () => {
  it('asks every item that has never been shown, cold and shuffled', () => {
    const { memory, today } = setup()
    const plan = pretestPlan(flags, memory, today(), seededRng(4))
    expect(plan).toMatchObject({ kind: 'pretest', returnMisses: false })
    const ids = plan.segments[0].cards.map((card) => card.item.id)
    expect(ids).toHaveLength(12)
    expect([...ids].sort()).toEqual(flags.items.map((it) => it.id).sort())
    expect(ids).not.toEqual(flags.items.map((it) => it.id))
  })

  it('lets a whole set be pre-tested in one sitting, and skips lessons for what was known', () => {
    const { clock, progress, memory, today } = setup()
    const session = new Session(pretestPlan(flags, memory, today(), seededRng(4)), { recorder: progress, now: clock.now })

    // Know everything except Chad and Iraq.
    const unknown = new Set(['chad', 'iraq'])
    while (session.getSnapshot().status === 'playing') {
      const snapshot = playing(session)
      if (snapshot.mode === 'free' && unknown.has(snapshot.item.id)) session.enter()
      else answer(session, clock)
    }

    const status = statusOf(flags, memory, today())
    expect(status.learned).toBe(10)
    expect(status.fresh.map((it) => it.id)).toEqual(['chad', 'iraq'])
    expect(status.untested).toEqual([])
    expect(status.due).toEqual([])
    // Known items are scheduled days away and did not use up the day's new items.
    expect(memory.get('flags', 'mali')?.card?.interval).toBeGreaterThan(7)
    expect(newItemsLeft(memory, today())).toBe(NEW_PER_DAY)

    // Nothing is left to pre-test, and the next lesson is just the two misses.
    expect(pretestPlan(flags, memory, today()).segments[0].cards).toEqual([])
    expect(lessonPlan(flags, memory, today(), seededRng(1)).segments[0].cards.map((card) => card.item.id)).toEqual(['chad', 'iraq'])
  })

  it('leaves out items already met in a lesson', () => {
    const { memory, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    const ids = pretestPlan(flags, memory, today(), seededRng(4)).segments[0].cards.map((card) => card.item.id)
    expect(ids.sort()).toEqual(['guam', 'iran', 'iraq', 'niue'])
  })
})

describe('mastery', () => {
  it('counts an item once its interval has passed 21 days', () => {
    const { clock, memory, today, run } = setup()
    run(lessonPlan(flags, memory, today(), seededRng(1)))
    expect(statusOf(flags, memory, today()).mastered).toBe(0)

    // Review on each due day until the interval is long enough.
    for (let round = 0; round < 6; round++) {
      const due = memory.get('flags', 'mali')!.card!.due
      clock.advance((due - today()) * DAY)
      run(reviewPlan([flags], memory, today(), seededRng(round)))
      if (memory.get('flags', 'mali')!.card!.interval > MASTERED_INTERVAL) break
    }
    const status = statusOf(flags, memory, today())
    expect(status.mastered).toBe(8)
    expect(status.learned).toBe(8)
  })
})
