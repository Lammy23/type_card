import { DefaultScheduler, Rating as FsrsRating, type DefaultSchedulerCard } from 'ts-fsrs'
import { dateOfDay } from './day.ts'
import type { Rating } from '../sets/types.ts'

/** What the scheduler remembers about one item. */
export interface CardState {
  /** The study day the item is next due. */
  due: number
  /** Days from the last graded day to `due`. */
  interval: number
  /** The study day of the last graded attempt. */
  lastGraded: number
  /** How many times the item has been graded. */
  reviews: number
  /** The FSRS memory model for this item. */
  memory: DefaultSchedulerCard
}

export interface Scheduler {
  /** The state after grading an item on a study day. `previous` is null for a new item. */
  grade(previous: CardState | null, rating: Rating, day: number): CardState
  /** The chance, from 0 to 1, of recalling the item on a study day. */
  retrievability(state: CardState, day: number): number
}

export const TARGET_RETENTION = 0.9

const GRADE = {
  again: FsrsRating.Again,
  hard: FsrsRating.Hard,
  good: FsrsRating.Good,
  easy: FsrsRating.Easy,
} as const

/**
 * The one place that talks to ts-fsrs. The app repeats missed cards inside a
 * session itself, so FSRS is only ever asked for whole-day intervals.
 */
export async function createScheduler(retention = TARGET_RETENTION): Promise<Scheduler> {
  const fsrs = await DefaultScheduler({
    desiredRetention: retention,
    // No learning steps in minutes and no random spread: the same log always
    // replays to the same schedule.
    enableShortTerm: false,
    enableFuzz: false,
  })

  return {
    grade(previous, rating, day) {
      const now = dateOfDay(day)
      const card = previous?.memory ?? fsrs.newCard({ now, cardId: 'item' })
      const next = fsrs.review({ card, grade: GRADE[rating], now }).card

      // A first Recall comes minutes after two study rounds and overstates
      // what will be remembered, so the first review is always the next day.
      // A pre-test pass (easy) had no study rounds and keeps the full interval.
      const studiedFirst = previous === null && rating !== 'easy'
      const interval = studiedFirst ? 1 : Math.max(1, Math.round(next.scheduledDays))

      return {
        due: day + interval,
        interval,
        lastGraded: day,
        reviews: (previous?.reviews ?? 0) + 1,
        memory: next,
      }
    },

    retrievability(state, day) {
      const elapsed = Math.max(0, day - state.lastGraded)
      return fsrs.model.forgettingCurve(state.memory, elapsed)
    },
  }
}
