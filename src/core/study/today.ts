import type { Memory } from './memory.ts'
import { lessonSegments, shuffled, spreadRecords, type Card, type Rng } from './queue.ts'
import type { SessionPlan } from './session.ts'
import type { Deck, Item } from '../sets/types.ts'

/** New items come in lessons of the set's size, up to this many a day unless the person has set another number. */
export const NEW_PER_DAY = 16

/** An item counts as mastered once its interval has passed this many days. */
export const MASTERED_INTERVAL = 21

/** Where one set stands on a study day. */
export interface DeckStatus {
  deck: Deck
  /** Never graded, in the set's order. The next lesson is the front of this list. */
  fresh: Item[]
  /** Due on or before the day. */
  due: Item[]
  /** Graded at least once. */
  learned: number
  /** Learned, with an interval longer than MASTERED_INTERVAL. */
  mastered: number
  /** Fresh items whose answer has never been shown, so they can still be asked cold. */
  untested: Item[]
}

export function statusOf(deck: Deck, memory: Memory, day: number): DeckStatus {
  const status: DeckStatus = { deck, fresh: [], due: [], learned: 0, mastered: 0, untested: [] }
  for (const item of deck.items) {
    const known = memory.get(deck.id, item.id)
    const card = known?.card
    if (!card) {
      status.fresh.push(item)
      if (!known?.shown) status.untested.push(item)
      continue
    }
    status.learned++
    if (card.interval > MASTERED_INTERVAL) status.mastered++
    if (card.due <= day) status.due.push(item)
  }
  return status
}

/**
 * Every due item from every set, shuffled together, in Recall. Cards made
 * from one record are kept apart, since one can show what another asks for.
 */
export function reviewPlan(decks: readonly Deck[], memory: Memory, day: number, rng: Rng = Math.random): SessionPlan {
  const cards: Card[] = decks.flatMap((deck) => statusOf(deck, memory, day).due.map((item) => ({ deck, item })))
  return { kind: 'review', segments: [{ stage: 'recall', cards: spreadRecords(shuffled(cards, rng)) }], returnMisses: true }
}

/**
 * The new items the next lesson can draw on. A set of records is taught one
 * kind of card at a time: every flag before any capital. So a lesson there
 * takes only the kind the first new item is, and one that finishes a kind is
 * short rather than topped up from the next.
 */
export function lessonPool(fresh: readonly Item[]): Item[] {
  const kind = fresh[0]?.card
  return kind === undefined ? [...fresh] : fresh.filter((item) => item.card === kind)
}

/** How many items the set's next lesson teaches. */
export function lessonLength(deck: Pick<Deck, 'lessonSize'>, fresh: readonly Item[]): number {
  return Math.min(deck.lessonSize, lessonPool(fresh).length)
}

/** The set's next few new items, through Copy, Cue and Recall. */
export function lessonPlan(deck: Deck, memory: Memory, day: number, rng: Rng = Math.random): SessionPlan {
  const pool = lessonPool(statusOf(deck, memory, day).fresh)
  // In set order the next lesson is the front of the list; at random it is any of them.
  const items = (deck.newOrder === 'random' ? shuffled(pool, rng) : pool).slice(0, deck.lessonSize)
  return { kind: 'lesson', segments: lessonSegments(deck, items, rng), returnMisses: true }
}

/**
 * Every new item that has never been shown, asked cold in a shuffled order so
 * the set's own order gives nothing away. A clean answer is graded Easy and
 * never needs a lesson. A miss shows the answer once and leaves the item new.
 */
export function pretestPlan(deck: Deck, memory: Memory, day: number, rng: Rng = Math.random): SessionPlan {
  const cards = statusOf(deck, memory, day).untested.map((item) => ({ deck, item }))
  return { kind: 'pretest', segments: [{ stage: 'recall', cards: spreadRecords(shuffled(cards, rng)) }], returnMisses: false }
}

/**
 * The whole set in Recall, once through, against the clock. A miss shows the
 * answer and costs time, and the card does not come back. The first Recall of
 * the day still sets each item's grade, so a speedrun doubles as its reviews.
 */
export function speedrunPlan(deck: Deck, rng: Rng = Math.random): SessionPlan {
  const cards = deck.items.map((item) => ({ deck, item }))
  return { kind: 'speedrun', segments: [{ stage: 'recall', cards: spreadRecords(shuffled(cards, rng)) }], returnMisses: false }
}

/** How many more new items today's limit allows. The limit is the person's own, or the usual one. */
export function newItemsLeft(memory: Memory, day: number, limit: number = NEW_PER_DAY): number {
  return Math.max(0, limit - memory.learnedOn(day))
}
