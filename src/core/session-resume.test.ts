import { describe, expect, it } from 'vitest'
import { lessonSegments } from './study/queue.ts'
import { restorePlan, savedProgress, Session, type SavedSession } from './study/session.ts'
import { answer, answerAll, deck, freshProgress, item, morningClock, playing } from './study/testing.ts'
import { seededRng } from './study/testing.ts'

const names = ['Mali', 'Chad', 'Peru', 'Fiji', 'Togo', 'Oman', 'Cuba', 'Laos']
const flags = deck(names.map((name) => item(name.toLowerCase(), name)))

function lesson() {
  const clock = morningClock()
  const { progress, saved } = freshProgress([flags])
  const plan = { kind: 'lesson' as const, segments: lessonSegments(flags, flags.items, seededRng(5)), returnMisses: true }
  const session = new Session(plan, { recorder: progress, now: clock.now })
  return { session, clock, progress, saved }
}

/** What a stored copy looks like when it comes back: plain data, no shared objects. */
const throughStorage = (state: SavedSession | null): SavedSession => JSON.parse(JSON.stringify(state)) as SavedSession

describe('taking up a lesson where it was left', () => {
  it('starts again on the same card, in the same round, with the same counts', () => {
    const { session, clock, progress } = lesson()
    for (let i = 0; i < 11; i++) answer(session, clock)
    const before = playing(session)
    expect(before.stage).toBe('cue')

    const saved = throughStorage(session.save())
    const plan = restorePlan(saved, [flags])
    expect(plan).not.toBeNull()
    const again = new Session(plan!, { recorder: progress, now: clock.now, restore: saved })
    const after = playing(again)

    expect(after.item.id).toBe(before.item.id)
    expect(after.stage).toBe('cue')
    expect(after.round).toBe(1)
    expect(after.rounds).toEqual(before.rounds)
    expect(after.stats).toEqual(before.stats)
    expect(after.cards.map((card) => card.item.id)).toEqual(before.cards.map((card) => card.item.id))
    expect(savedProgress(saved)).toEqual({ stage: 'cue', done: 3, total: 8 })
  })

  it('keeps a missed card waiting to be retyped, and still brings it back after two', () => {
    const { session, clock, progress } = lesson()
    for (let i = 0; i < 8; i++) answer(session, clock)
    const missed = playing(session).item.id
    session.enter()
    expect(playing(session).mode).toBe('fix')

    const saved = throughStorage(session.save())
    expect(saved.fixing).toMatchObject({ outcome: 'blank' })
    const again = new Session(restorePlan(saved, [flags])!, { recorder: progress, now: clock.now, restore: saved })
    expect(playing(again)).toMatchObject({ mode: 'fix', target: playing(session).target })
    expect(playing(again).miss?.outcome).toBe('blank')

    answer(again, clock)
    expect(playing(again).rounds[1]).toEqual({ stage: 'cue', done: 1, total: 9 })
    answer(again, clock)
    answer(again, clock)
    expect(playing(again).item.id).toBe(missed)
  })

  it('finishes with the same results as a lesson played straight through', () => {
    const straight = lesson()
    answerAll(straight.session, straight.clock)

    const broken = lesson()
    for (let i = 0; i < 13; i++) answer(broken.session, broken.clock)
    const saved = throughStorage(broken.session.save())
    const again = new Session(restorePlan(saved, [flags])!, { recorder: broken.progress, now: broken.clock.now, restore: saved })
    answerAll(again, broken.clock)

    const done = again.getSnapshot()
    expect(done.status).toBe('done')
    expect(done.stats.cards).toBe(24)
    expect(done.stats.hits).toBe(16)
    const ratings = (results: typeof done.results) => results.map((result) => [result.item.id, result.rating, result.recall])
    expect(ratings(done.results)).toEqual(ratings(straight.session.getSnapshot().results))
    // Every attempt reached the log once: none repeated, none lost.
    expect(broken.saved).toHaveLength(24)
  })

  it('has nothing to save once the lesson is over', () => {
    const { session, clock } = lesson()
    answerAll(session, clock)
    expect(session.save()).toBeNull()
  })

  it('cannot be taken up when an item it needs has gone from the set', () => {
    const { session, clock } = lesson()
    answer(session, clock)
    const saved = throughStorage(session.save())
    const smaller = { ...flags, items: flags.items.filter((it) => it.id !== 'peru') }
    expect(restorePlan(saved, [smaller])).toBeNull()
    expect(restorePlan(saved, [])).toBeNull()
  })
})
