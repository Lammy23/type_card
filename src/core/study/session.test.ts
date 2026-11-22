import { describe, expect, it } from 'vitest'
import { dayOf } from './day.ts'
import { PAUSE_MS } from '../answers/input.ts'
import { lessonSegments } from './queue.ts'
import { IDLE_CAP_MS, Session, type PlayingSnapshot } from './session.ts'
import { answer, answerAll, deck, freshProgress, item, morningClock, playing, seededRng, typeText } from './testing.ts'
import type { Deck, Item } from '../sets/types.ts'

const names = ['Mali', 'Chad', 'Peru', 'Fiji', 'Togo', 'Oman', 'Cuba', 'Laos']
const items = names.map((name) => item(name.toLowerCase(), name))
const flags = deck(items)

/** Start a lesson on some of a set's items. */
function start(from: Deck = flags, lesson: readonly Item[] = from.items) {
  const clock = morningClock()
  const { progress, saved } = freshProgress([from])
  const session = new Session(
    { kind: 'lesson', segments: lessonSegments(from, lesson, seededRng(5)), returnMisses: true },
    { recorder: progress, now: clock.now },
  )
  return { session, clock, progress, saved }
}

function slot(snapshot: PlayingSnapshot, name: string): string | undefined {
  return snapshot.cards.find((card) => card.slot === name)?.item.id
}

describe('Session: a lesson', () => {
  it('plays a lesson of 8 from start to finish on typing alone', () => {
    const { session, clock, saved } = start()
    const stages: string[] = []
    while (session.getSnapshot().status === 'playing') {
      stages.push(playing(session).stage)
      answer(session, clock)
    }
    expect(stages).toEqual([...Array(8).fill('copy'), ...Array(8).fill('cue'), ...Array(8).fill('recall')])

    const done = session.getSnapshot()
    expect(done.status).toBe('done')
    expect(done.kind).toBe('lesson')
    expect(done.stats).toMatchObject({ cards: 24, hits: 16, misses: 0, accuracy: 1 })
    expect(done.results).toHaveLength(8)
    expect(done.results.every((result) => result.recall === 'clean' && result.cueMisses === 0)).toBe(true)
    expect(session.attempts).toHaveLength(24)
    expect(saved).toEqual(session.attempts)
  })

  it('grades a clean lesson Good and brings every item back the next day', () => {
    const { session, clock } = start()
    answerAll(session, clock)
    const today = dayOf(clock.now())
    for (const result of session.getSnapshot().results) {
      expect(result).toMatchObject({ rating: 'good', due: today + 1 })
    }
  })

  it('starts in Copy with the answer available to show', () => {
    const { session } = start()
    const snapshot = playing(session)
    expect(snapshot).toMatchObject({ kind: 'lesson', stage: 'copy', mode: 'copy', buffer: '', target: 'Mali', round: 0 })
    expect(snapshot.deck).toBe(flags)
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
    expect(playing(session)).toMatchObject({ stage: 'cue', round: 1 })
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
    expect(result).toMatchObject({ cueMisses: 1, recallMisses: 0, recall: null, rating: null })
  })

  it('caps the grade at Hard after a miss in Cue', () => {
    const { session, clock } = start()
    for (let i = 0; i < 8; i++) answer(session, clock)
    const missedId = playing(session).item.id
    session.enter()
    answerAll(session, clock)

    const results = session.getSnapshot().results
    expect(results.find((r) => r.item.id === missedId)).toMatchObject({ recall: 'clean', rating: 'hard' })
    expect(results.filter((r) => r.rating === 'good')).toHaveLength(7)
  })

  it('keeps a card in Recall until it is typed cleanly, and grades only the first try', () => {
    const { session, clock } = start()
    for (let i = 0; i < 16; i++) answer(session, clock)
    const missedId = playing(session).item.id
    expect(playing(session)).toMatchObject({ stage: 'recall', round: 2 })

    typeText(session, clock, 'zzz')
    session.enter()
    answer(session, clock)

    let showings = 0
    while (session.getSnapshot().status === 'playing') {
      if (playing(session).item.id === missedId) showings++
      answer(session, clock)
    }
    expect(showings).toBe(1)

    const done = session.getSnapshot()
    expect(done.results.find((r) => r.item.id === missedId)).toMatchObject({
      recall: 'wrong',
      recallMisses: 1,
      rating: 'again',
      due: dayOf(clock.now()) + 1,
    })
    expect(done.rounds[2]).toEqual({ stage: 'recall', done: 9, total: 9 })
    expect(done.stats).toMatchObject({ cards: 25, hits: 16, misses: 1 })
    expect(done.stats.accuracy).toBeCloseTo(16 / 17)

    const graded = session.attempts.filter((attempt) => attempt.itemId === missedId && attempt.rating !== null)
    expect(graded.map((attempt) => attempt.rating)).toEqual(['again'])
  })

  it('logs each attempt with what was typed, how long it took and its grade', () => {
    const { session, clock } = start()
    for (let i = 0; i < 16; i++) answer(session, clock)
    const target = playing(session).item
    const other = items.find((candidate) => candidate.id !== target.id)!

    clock.advance(2_000)
    session.setText(other.answers[0])

    expect(session.attempts.at(-1)).toEqual({
      deckId: 'test',
      itemId: target.id,
      ts: clock.now(),
      day: dayOf(clock.now()),
      mode: 'lesson',
      stage: 'recall',
      outcome: 'confusion',
      rating: 'again',
      typed: other.answers[0],
      confusedWith: other.id,
      firstKeyMs: 2_000,
      totalMs: 2_000,
      keystrokes: 4,
      backspaces: 0,
      run: null,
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
    answerAll(session, clock)
    expect(session.getSnapshot().status).toBe('done')
    session.setText('x')
    session.enter()
    session.tick()
    expect(session.getSnapshot().status).toBe('done')
    expect(session.attempts).toHaveLength(3)
  })
})

describe('Session: a pre-test', () => {
  function pretest() {
    const clock = morningClock()
    const { progress } = freshProgress([flags])
    const cards = items.slice(0, 3).map((it) => ({ deck: flags, item: it }))
    const session = new Session(
      { kind: 'pretest', segments: [{ stage: 'recall', cards }], returnMisses: false },
      { recorder: progress, now: clock.now },
    )
    return { session, clock, progress }
  }

  it('asks each item cold and grades a clean answer Easy, days away', () => {
    const { session, clock } = pretest()
    expect(playing(session)).toMatchObject({ kind: 'pretest', stage: 'recall', mode: 'free' })
    answer(session, clock)
    const [first] = session.getSnapshot().results
    expect(first).toMatchObject({ recall: 'clean', rating: 'easy' })
    expect(first.due).toBeGreaterThan(dayOf(clock.now()) + 7)
  })

  it('shows the answer after a miss, then moves on without bringing the card back', () => {
    const { session, clock, progress } = pretest()
    session.enter()
    expect(playing(session)).toMatchObject({ mode: 'fix', target: 'Mali' })
    answer(session, clock)

    expect(playing(session).item.id).toBe('chad')
    expect(playing(session).rounds).toEqual([{ stage: 'recall', done: 1, total: 3 }])
    answerAll(session, clock)

    const results = session.getSnapshot().results
    expect(results.map((r) => r.rating)).toEqual([null, 'easy', 'easy'])
    // The missed item was not graded, so it is still new and waits for a lesson.
    expect(progress.memory.get('test', 'mali')).toMatchObject({ shown: true, card: null })
  })
})

describe('Session: a review across sets', () => {
  it('judges each card by its own set\'s rules', () => {
    const symbols = deck([item('cobalt', 'Co')], { id: 'symbols', fold: false })
    const clock = morningClock()
    const { progress } = freshProgress([flags, symbols])
    const session = new Session(
      {
        kind: 'review',
        segments: [
          {
            stage: 'recall',
            cards: [
              { deck: symbols, item: symbols.items[0] },
              { deck: flags, item: items[0] },
            ],
          },
        ],
        returnMisses: true,
      },
      { recorder: progress, now: clock.now },
    )

    // Case counts in the symbols set: "co" does not match "Co".
    typeText(session, clock, 'co')
    expect(playing(session).item.id).toBe('cobalt')
    session.setText('Co')
    // It does not count in the flags set.
    expect(playing(session).deck).toBe(flags)
    typeText(session, clock, 'MALI')
    expect(session.getSnapshot().status).toBe('done')
    expect(session.attempts.map((attempt) => attempt.deckId)).toEqual(['symbols', 'test'])
  })
})
