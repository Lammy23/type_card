import { dayOf } from './day.ts'
import type { AttemptCore } from '../answers/input.ts'
import type { Memory } from './memory.ts'
import type { Card } from './queue.ts'
import type { CardState } from './scheduler.ts'
import type { Attempt, Rating, StudyMode } from '../sets/types.ts'

/** What became of an attempt once it was judged. */
export interface Recorded {
  attempt: Attempt
  /** The grade it earned, or null for study and practice. */
  rating: Rating | null
  /** The item's schedule after the attempt, or null if it has never been graded. */
  state: CardState | null
}

/** Something a session hands its attempts to. */
export interface Recorder {
  /** `run` is the start time of the speedrun the attempt belongs to, if it is in one. */
  record(card: Card, mode: StudyMode, core: AttemptCore, ts: number, run?: number | null): Recorded
}

/**
 * Judges each attempt as it happens and passes it on to be stored. Grading
 * goes through the same `Memory.apply` that replays the log at startup, so
 * what is on screen now and what a restart rebuilds cannot drift apart.
 */
export class Progress implements Recorder {
  readonly memory: Memory
  private readonly save: (attempt: Attempt) => void

  constructor(memory: Memory, save: (attempt: Attempt) => void = () => {}) {
    this.memory = memory
    this.save = save
  }

  record(card: Card, mode: StudyMode, core: AttemptCore, ts: number, run: number | null = null): Recorded {
    const ungraded = { deckId: card.deck.id, itemId: card.item.id, ts, day: dayOf(ts), mode, ...core, run }
    const rating = this.memory.apply(ungraded)
    const attempt: Attempt = { ...ungraded, rating }
    this.save(attempt)
    return { attempt, rating, state: this.memory.get(card.deck.id, card.item.id)?.card ?? null }
  }
}
