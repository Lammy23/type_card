import { describe, expect, it } from 'vitest'
import { PAUSE_MS } from './input.ts'
import { IDLE_CAP_MS, LessonSession, type PlayingSnapshot } from './session.ts'
import { deck, fakeClock, item, seededRng } from './testing.ts'
import type { Item } from './types.ts'

const names = ['Mali', 'Chad', 'Peru', 'Fiji', 'Togo', 'Oman', 'Cuba', 'Laos']
const items = names.map((name) => item(name.toLowerCase(), name))
const flags = deck(items)

function start(from = flags, lesson: readonly Item[] = from.items) {
  const clock = fakeClock()
  const session = new LessonSession(from, lesson, { now: clock.now, rng: seededRng(5) })
  return { session, clock }
}

function playing(session: LessonSession): PlayingSnapshot {
  const snapshot = session.getSnapshot()
  if (snapshot.status !== 'playing') throw new Error('the lesson is over')
  return snapshot
}

function slot(snapshot: PlayingSnapshot, name: string): string | undefined {
  return snapshot.cards.find((card) => card.slot === name)?.item.id
}

/** Type text one key at a time, taking a second over it. */
function type(session: LessonSession, clock: ReturnType<typeof fakeClock>, text: string): void {
  clock.advance(1_000)
  for (const key of text) session.setText(playing(session).buffer + key)
}

/** Answer the current card correctly. */
function answer(session: LessonSession, clock: ReturnType<typeof fakeClock>): void {
  const before = playing(session)
  const card = before.cards.find((c) => c.slot === 'current')?.key
  type(session, clock, before.item.answers[0])
  const after = session.getSnapshot()
  const same = after.status === 'playing' && after.cards.find((c) => c.slot === 'current')?.key === card
  if (same && after.pendingUntil !== null) {
    clock.advance(PAUSE_MS)
    session.tick()
  }
}

describe('LessonSession', () => {
  it('plays a lesson of 8 from start to finish on typing alone', () => {
    const { session, clock } = start()
    const stages: string[] = []
    while (session.getSnapshot().status === 'playing') {
      stages.push(playing(session).stage)
      answer(session, clock)
    }
    expect(stages).toEqual([...Array(8).fill('copy'), ...Array(8).fill('cue'), ...Array(8).fill('recall')])

    const done = session.getSnapshot()
    expect(done.status).toBe('done')
    expect(done.stats).toMatchObject({ cards: 24, hits: 16, misses: 0, accuracy: 1 })
    expect(done.results.every((result) => result.recall === 'clean' && result.cueMisses === 0)).toBe(true)
    expect(session.attempts).toHaveLength(24)
  })

  it('starts in Copy with the answer available to show', () => {
    const { session } = start()
    const snapshot = playing(session)
    expect(snapshot).toMatchObject({ stage: 'copy', mode: 'copy', buffer: '', target: 'Mali' })
    expect(snapshot.stats).toMatchObject({ cards: 0, accuracy: null, perMinute: null })
  })

  it('shows the previous and next cards beside the current one', () => {
    const { session, clock } = start()
    expect(playing(session).cards.map((card) => card.slot)).toEqual(['current', 'next'])
    answer(session, clock)
    answer(session, clock)
    const snapshot = playing(session)
    expect(snapshot.cards.map((card) => card.slot)).toEqual(['gone', 'prev', 'current', 'next'])
    expect(snapshot.cards.map((card) => card.item.id)).toEqual(['mali', 'chad', 'peru', 'fiji'])
  })

  it('keeps a card\'s key as it moves across the carousel', () => {
    const { session, clock } = start()
    const next = playing(session).cards.find((card) => card.slot === 'next')
    answer(session, clock)
    const current = playing(session).cards.find((card) => card.slot === 'current')
    expect(current?.key).toBe(next?.key)
  })

  it('counts a blocked key in Copy as neither a miss nor an attempt', () => {
    const { session } = start()
    session.setText('x')
    const snapshot = playing(session)
    expect(snapshot.rejections).toBe(1)
    expect(snapshot.buffer).toBe('')
    expect(snapshot.stats.misses).toBe(0)
    expect(session.attempts).toHaveLength(0)
  })

  it('grows the Cue round from 8 to 9 on a miss and brings the card back after two', () => {
    const { session, clock } = start()
    for (let i = 0; i < 8; i++) answer(session, clock)

    const missedId = playing(session).item.id
    expect(playing(session).stage).toBe('cue')
    session.enter()

    const fixing = playing(session)
    expect(fixing.mode).toBe('fix')
    expect(fixing.miss?.outcome).toBe('blank')
    expect(fixing.rounds[1]).toEqual({ stage: 'cue', done: 0, total: 8 })

    answer(session, clock)
    expect(playing(session).rounds[1]).toEqual({ stage: 'cue', done: 1, total: 9 })
    expect(playing(session).item.id).not.toBe(missedId)
    answer(session, clock)
    expect(playing(session).item.id).not.toBe(missedId)
    answer(session, clock)
    expect(playing(session).item.id).toBe(missedId)
    expect(playing(session).mode).toBe('free')

    const result = session.getSnapshot().results.find((r) => r.item.id === missedId)
    expect(result).toMatchObject({ cueMisses: 1, recallMisses: 0, recall: null })
  })

  it('keeps a card in Recall until it is typed cleanly, and remembers the first try', () => {
    const { session, clock } = start()
    for (let i = 0; i < 16; i++) answer(session, clock)
    const missedId = playing(session).item.id
    expect(playing(session).stage).toBe('recall')

    type(session, clock, 'zzz')
    session.enter()
    answer(session, clock)

    let showings = 0
    while (session.getSnapshot().status === 'playing') {
      if (playing(session).item.id === missedId) showings++
      answer(session, clock)
    }
    expect(showings).toBe(1)

    const done = session.getSnapshot()
    expect(done.results.find((r) => r.item.id === missedId)).toMatchObject({ recall: 'wrong', recallMisses: 1 })
    expect(done.rounds[2]).toEqual({ stage: 'recall', done: 9, total: 9 })
    expect(done.stats).toMatchObject({ cards: 25, hits: 16, misses: 1 })
    expect(done.stats.accuracy).toBeCloseTo(16 / 17)
  })

  it('logs each attempt with what was typed and how long it took', () => {
    const { session, clock } = start()
    for (let i = 0; i < 16; i++) answer(session, clock)
    const target = playing(session).item
    const other = items.find((candidate) => candidate.id !== target.id)!

    clock.advance(2_000)
    session.setText(other.answers[0])

    expect(session.attempts.at(-1)).toEqual({
      itemId: target.id,
      ts: clock.now(),
      mode: 'lesson',
      stage: 'recall',
      outcome: 'confusion',
      typed: other.answers[0],
      confusedWith: other.id,
      firstKeyMs: 2_000,
      totalMs: 2_000,
      keystrokes: 4,
      backspaces: 0,
    })
    expect(playing(session).miss).toMatchObject({ outcome: 'confusion', other })
  })

  it('makes an answer that begins a longer one wait out a pause', () => {
    const tables = deck([item('2x2', '4'), item('5x8', '40')], { mixups: 'enter' })
    const { session, clock } = start(tables)
    answer(session, clock)
    answer(session, clock)

    while (playing(session).item.id !== '2x2') answer(session, clock)
    expect(playing(session).mode).toBe('free')
    session.setText('4')
    const waiting = playing(session)
    expect(waiting.item.id).toBe('2x2')
    expect(waiting.pendingUntil).toBe(clock.now() + PAUSE_MS)

    session.tick()
    expect(playing(session).item.id).toBe('2x2')
    clock.advance(PAUSE_MS)
    session.tick()
    expect(slot(playing(session), 'prev')).toBe('2x2')
  })

  it('reports speed once three cards are done, ignoring long pauses', () => {
    const { session, clock } = start()
    answer(session, clock)
    answer(session, clock)
    expect(playing(session).stats.perMinute).toBeNull()
    answer(session, clock)
    expect(playing(session).stats.perMinute).toBeCloseTo(60)

    clock.advance(10 * 60_000)
    answer(session, clock)
    const stats = playing(session).stats
    expect(stats.activeMs).toBe(3_000 + IDLE_CAP_MS)
    expect(stats.perMinute).toBeCloseTo(4 / ((3_000 + IDLE_CAP_MS) / 60_000))
  })

  it('tells subscribers about each change and stops when asked', () => {
    const { session } = start()
    let calls = 0
    const unsubscribe = session.subscribe(() => calls++)
    const before = session.getSnapshot()
    session.setText('m')
    expect(calls).toBe(1)
    expect(session.getSnapshot()).not.toBe(before)
    unsubscribe()
    session.setText('ma')
    expect(calls).toBe(1)
  })

  it('ignores input once the lesson is over', () => {
    const { session, clock } = start(flags, items.slice(0, 1))
    answer(session, clock)
    answer(session, clock)
    answer(session, clock)
    expect(session.getSnapshot().status).toBe('done')
    session.setText('x')
    session.enter()
    session.tick()
    expect(session.getSnapshot().status).toBe('done')
    expect(session.attempts).toHaveLength(3)
  })
})
