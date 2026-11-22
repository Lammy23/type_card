import { rate } from './grading.ts'
import type { CardState, Scheduler } from './scheduler.ts'
import type { Attempt, Deck, Rating } from '../sets/types.ts'

/** Everything known about one item, worked out from its attempts. */
export interface ItemMemory {
  /** The answer has been on screen at some point. False means a pre-test is still possible. */
  shown: boolean
  /** The last study day a Cue attempt missed. Caps that day's grade at Hard. */
  cueMissDay: number | null
  /** The study day the item was first graded in a lesson. Counts toward the daily limit of new items. */
  learnedDay: number | null
  /** Null until the first graded Recall. */
  card: CardState | null
}

/** An attempt before it has been judged for a grade. */
export type UngradedAttempt = Omit<Attempt, 'rating'>

/**
 * Progress, rebuilt from the attempt log. Applying the attempts in order is
 * the only way state changes, so replaying the log after a restart, or after
 * a rule here changes, gives the schedule those rules imply.
 */
export class Memory {
  private readonly scheduler: Scheduler
  private readonly nearMiss = new Map<string, 'hard' | 'again'>()
  private readonly items = new Map<string, ItemMemory>()

  constructor(scheduler: Scheduler, decks: readonly Pick<Deck, 'id' | 'nearMiss'>[] = []) {
    this.scheduler = scheduler
    for (const deck of decks) this.nearMiss.set(deck.id, deck.nearMiss)
  }

  /** Rebuild progress from a stored log. */
  static replay(scheduler: Scheduler, decks: readonly Pick<Deck, 'id' | 'nearMiss'>[], attempts: readonly UngradedAttempt[]): Memory {
    const memory = new Memory(scheduler, decks)
    for (const attempt of attempts) memory.apply(attempt)
    return memory
  }

  get(deckId: string, itemId: string): ItemMemory | undefined {
    return this.items.get(keyOf(deckId, itemId))
  }

  /** How many items were first learned in a lesson on this study day. */
  learnedOn(day: number): number {
    let count = 0
    for (const item of this.items.values()) if (item.learnedDay === day) count++
    return count
  }

  retrievability(state: CardState, day: number): number {
    return this.scheduler.retrievability(state, day)
  }

  /**
   * Take one attempt into account and return the grade it earned, or null if
   * it was study or practice. Only the first Recall attempt of a day is graded.
   */
  apply(attempt: UngradedAttempt): Rating | null {
    const key = keyOf(attempt.deckId, attempt.itemId)
    const item = this.items.get(key) ?? { shown: false, cueMissDay: null, learnedDay: null, card: null }
    this.items.set(key, item)

    const clean = attempt.outcome === 'clean'
    const cold = !item.shown && item.card === null
    // Whatever the stage, the answer is on screen by the time an attempt ends:
    // it was given in Copy, typed correctly, or shown after a miss.
    item.shown = true

    if (attempt.stage === 'copy') return null
    if (attempt.stage === 'cue') {
      if (!clean) item.cueMissDay = attempt.day
      return null
    }

    // A pre-test miss only says the item needs a lesson. It is not graded, so
    // the lesson's own Recall can still set the grade the same day.
    if (attempt.mode === 'pretest' && !clean) return null
    // A speedrun covers the whole set, new items included. Missing one that has
    // never been graded is treated the same way: it still needs its lesson.
    if (attempt.mode === 'speedrun' && item.card === null && !clean) return null

    // Later attempts the same day are practice. So is anything logged out of
    // order, which a clock change could cause.
    if (item.card && attempt.day <= item.card.lastGraded) return null

    const rating = rate(attempt.outcome, {
      cold,
      cueMissToday: item.cueMissDay === attempt.day,
      nearMiss: this.nearMiss.get(attempt.deckId) ?? 'hard',
    })
    item.card = this.scheduler.grade(item.card, rating, attempt.day)
    if (attempt.mode === 'lesson' && item.learnedDay === null) item.learnedDay = attempt.day
    return rating
  }
}

function keyOf(deckId: string, itemId: string): string {
  return `${deckId}\u0000${itemId}`
}
