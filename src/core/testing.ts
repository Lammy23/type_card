import type { Deck, Item } from './types.ts'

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
    lessonSize: 8,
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
