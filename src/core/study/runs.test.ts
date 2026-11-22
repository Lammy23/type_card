import { describe, expect, it } from 'vitest'
import { MISS_PENALTY_MS, bestRun, runTime, runsOf } from './runs.ts'
import { Session } from './session.ts'
import { deck, fakeClock, freshProgress, item, seededRng } from './testing.ts'
import { speedrunPlan } from './today.ts'
import type { Attempt } from '../sets/types.ts'

const flags = deck([item('jp', 'Japan'), item('fr', 'France'), item('it', 'Italy')], { id: 'flags' })

/** One speedrun attempt, with the parts a test does not care about filled in. */
function attempt(run: number | null, itemId: string, overrides: Partial<Attempt> = {}): Attempt {
  return {
    deckId: 'flags',
    itemId,
    ts: (run ?? 0) + 1,
    day: 20_000,
    mode: 'speedrun',
    stage: 'recall',
    outcome: 'clean',
    rating: null,
    typed: '',
    confusedWith: null,
    firstKeyMs: null,
    totalMs: 2_000,
    keystrokes: 0,
    backspaces: 0,
    run,
    ...overrides,
  }
}

describe('runsOf', () => {
  it('groups attempts by the run they carry and adds up the clock', () => {
    const log = [
      attempt(100, 'jp'),
      attempt(100, 'fr', { totalMs: 3_000, outcome: 'wrong' }),
      attempt(100, 'it', { totalMs: 1_500 }),
      attempt(900, 'fr'),
    ]
    expect(runsOf(log, flags)).toEqual([
      { deckId: 'flags', startedAt: 100, day: 20_000, answered: 3, misses: 1, cardMs: 6_500, timeMs: 6_500 + MISS_PENALTY_MS, complete: true },
      { deckId: 'flags', startedAt: 900, day: 20_000, answered: 1, misses: 0, cardMs: 2_000, timeMs: 2_000, complete: false },
    ])
  })

  it('leaves out other sets, other modes and attempts with no run', () => {
    const log = [
      attempt(100, 'jp', { deckId: 'capitals' }),
      attempt(100, 'jp', { mode: 'review' }),
      attempt(null, 'jp'),
      { ...attempt(100, 'jp'), run: undefined },
    ]
    expect(runsOf(log, flags)).toEqual([])
  })

  it('stops counting a run as complete once the set has grown', () => {
    const log = [attempt(100, 'jp'), attempt(100, 'fr'), attempt(100, 'it')]
    expect(runsOf(log, flags)[0].complete).toBe(true)
    const bigger = deck([...flags.items, item('de', 'Germany')], { id: 'flags' })
    expect(runsOf(log, bigger)[0].complete).toBe(false)
  })
})

describe('bestRun', () => {
  it('is the fastest complete run, penalties included', () => {
    const log = [
      // Fast on the cards, but a miss costs ten seconds.
      attempt(100, 'jp', { totalMs: 500 }),
      attempt(100, 'fr', { totalMs: 500, outcome: 'blank' }),
      attempt(100, 'it', { totalMs: 500 }),
      // Slower and clean.
      attempt(200, 'jp'),
      attempt(200, 'fr'),
      attempt(200, 'it'),
      // Fastest of all, but it never finished.
      attempt(300, 'jp', { totalMs: 100 }),
    ]
    const best = bestRun(runsOf(log, flags))
    expect(best).toMatchObject({ startedAt: 200, timeMs: 6_000 })
    expect(runTime(1_500, 1)).toBe(11_500)
  })

  it('is null when no run was finished', () => {
    expect(bestRun(runsOf([attempt(100, 'jp')], flags))).toBeNull()
    expect(bestRun([])).toBeNull()
  })
})

describe('a speedrun session', () => {
  it('asks every item once, does not bring a miss back, and marks its attempts with the run', () => {
    const clock = fakeClock()
    const { progress, saved } = freshProgress([flags])
    const plan = speedrunPlan(flags, seededRng(3))
    expect(plan).toMatchObject({ kind: 'speedrun', returnMisses: false })
    expect(plan.segments).toHaveLength(1)
    expect(plan.segments[0].cards.map((card) => card.item.id).sort()).toEqual(['fr', 'it', 'jp'])

    const startedAt = clock.now()
    const session = new Session(plan, { recorder: progress, now: clock.now })
    let asked = 0
    for (let snapshot = session.getSnapshot(); snapshot.status === 'playing'; snapshot = session.getSnapshot()) {
      clock.advance(1_000)
      if (snapshot.mode === 'fix') {
        // After a miss the answer is retyped, and the card is not asked again.
        session.setText(snapshot.item.answers[0])
        continue
      }
      asked++
      if (asked === 2) session.enter()
      else session.setText(snapshot.item.answers[0])
    }

    expect(asked).toBe(3)
    expect(saved).toHaveLength(3)
    expect(saved.every((entry) => entry.mode === 'speedrun' && entry.run === startedAt)).toBe(true)
    const [run] = runsOf(saved, flags)
    expect(run).toMatchObject({ answered: 3, misses: 1, complete: true, cardMs: 3_000, timeMs: 3_000 + MISS_PENALTY_MS })
  })

  it('grades what is known and leaves a missed new item for its lesson', () => {
    const clock = fakeClock()
    const { progress } = freshProgress([flags])
    const session = new Session(speedrunPlan(flags, seededRng(3)), { recorder: progress, now: clock.now })
    const missedId = session.getSnapshot().status === 'playing' ? (session.getSnapshot() as { item: { id: string } }).item.id : ''
    session.enter()
    for (let snapshot = session.getSnapshot(); snapshot.status === 'playing'; snapshot = session.getSnapshot()) {
      session.setText(snapshot.item.answers[0])
    }
    // Known cold, so Easy. The missed one has no card yet: it was never graded.
    for (const { id } of flags.items) {
      const card = progress.memory.get('flags', id)?.card ?? null
      if (id === missedId) expect(card).toBeNull()
      else expect(card).not.toBeNull()
    }
  })
})
