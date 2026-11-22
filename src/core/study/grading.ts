import type { Outcome, Rating } from '../sets/types.ts'

export interface GradeContext {
  /** The answer had never been on screen before this attempt: a pre-test. */
  cold: boolean
  /** A Cue attempt on this item missed earlier the same day. */
  cueMissToday: boolean
  /** What the set says a near-miss spelling is worth. */
  nearMiss: 'hard' | 'again'
}

/**
 * Turn what happened in Recall into an FSRS grade. Typing is the proof, so
 * there is no self-rating: the grade follows from the outcome alone.
 */
export function rate(outcome: Outcome, context: GradeContext): Rating {
  switch (outcome) {
    case 'clean':
      if (context.cold) return 'easy'
      return context.cueMissToday ? 'hard' : 'good'
    case 'near':
      return context.nearMiss
    case 'wrong':
    case 'blank':
    case 'confusion':
      return 'again'
  }
}
