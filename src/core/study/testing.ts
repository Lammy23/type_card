import { PAUSE_MS } from '../answers/input.ts'
import { Memory } from './memory.ts'
import { Progress } from './progress.ts'
import { createScheduler } from './scheduler.ts'
import type { PlayingSnapshot, Session } from './session.ts'
import type { Attempt, Deck, Item } from '../sets/types.ts'

/** Helpers shared by the core's unit tests. */

export function item(id: string, ...answers: string[]): Item {
  return { id, answers: answers.length ? answers : [id], prompt: { type: 'text', src: id } }
}

export function deck(items: Item[], options: Partial<Deck> = {}): Deck {
  return {
    id: 'test',
    name: 'Test',
    description: '',
    fold: true,
    mixups: 'instant',
    nearMiss: 'hard',
    lessonSize: 8,
    newOrder: 'set',
    items,
    ...options,
  }
}

/** A clock that only moves when told to. */
export function fakeClock(start = 1_000_000) {
  let time = start
  return {
    now: () => time,
    advance(ms: number) {
      time += ms
    },
  }
}

/** A repeatable stand-in for Math.random. */
export function seededRng(seed = 1): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One scheduler for all tests: building it is the only slow part. */
export const scheduler = await createScheduler()

/** Fresh progress that keeps what it is asked to save in `saved`. */
export function freshProgress(decks: Deck[] = []) {
  const saved: Attempt[] = []
  const progress = new Progress(new Memory(scheduler, decks), (attempt) => saved.push(attempt))
  return { progress, saved }
}

/** A clock set to 09:00 local time on a fixed date. Study days roll over at 04:00. */
export function morningClock() {
  return fakeClock(new Date(2026, 10, 14, 9, 0, 0).getTime())
}

export const HOUR = 3_600_000
export const DAY = 24 * HOUR

type Clock = ReturnType<typeof fakeClock>

/** The snapshot of a session that is still going. */
export function playing(session: Session): PlayingSnapshot {
  const snapshot = session.getSnapshot()
  if (snapshot.status !== 'playing') throw new Error('the session is over')
  return snapshot
}

/** Type text one key at a time, taking a second over it. */
export function typeText(session: Session, clock: Clock, text: string): void {
  clock.advance(1_000)
  for (const key of text) session.setText(playing(session).buffer + key)
}

/** Answer the current card correctly, waiting out the pause if there is one. */
export function answer(session: Session, clock: Clock): void {
  const before = playing(session)
  const card = before.cards.find((c) => c.slot === 'current')?.key
  typeText(session, clock, before.item.answers[0])
  const after = session.getSnapshot()
  const same = after.status === 'playing' && after.cards.find((c) => c.slot === 'current')?.key === card
  if (same && after.pendingUntil !== null) {
    clock.advance(PAUSE_MS)
    session.tick()
  }
}

/** Answer every card correctly until the session ends. */
export function answerAll(session: Session, clock: Clock): void {
  while (session.getSnapshot().status === 'playing') answer(session, clock)
}
