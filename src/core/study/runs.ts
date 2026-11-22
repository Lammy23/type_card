import type { Attempt, Deck } from '../sets/types.ts'

/** What a miss costs in a speedrun, added to the clock. */
export const MISS_PENALTY_MS = 10_000

/** One speedrun of one set, worked out from the attempt log. */
export interface Run {
  deckId: string
  /** When the run began. This is what ties its attempts together in the log. */
  startedAt: number
  /** The study day it was run on. */
  day: number
  /** Cards answered, right or wrong. */
  answered: number
  misses: number
  /** Time spent on the cards themselves: from each card appearing to its answer. */
  cardMs: number
  /** The run's time: the cards, plus a penalty for each miss. */
  timeMs: number
  /** Whether every item of the set was answered. Only a complete run can be a best. */
  complete: boolean
}

/** The clock for a run so far. Retyping after a miss is not timed: the penalty stands in for it. */
export function runTime(cardMs: number, misses: number): number {
  return cardMs + misses * MISS_PENALTY_MS
}

/**
 * Every speedrun of a set in the log, oldest first. A run is complete when it
 * answered each of the set's items as they are now, so a best time set before
 * the set grew no longer counts as one.
 */
export function runsOf(attempts: readonly Attempt[], deck: Pick<Deck, 'id' | 'items'>): Run[] {
  const groups = new Map<number, Attempt[]>()
  for (const attempt of attempts) {
    if (attempt.mode !== 'speedrun' || attempt.deckId !== deck.id || attempt.run == null) continue
    const group = groups.get(attempt.run)
    if (group) group.push(attempt)
    else groups.set(attempt.run, [attempt])
  }

  const runs: Run[] = []
  for (const [startedAt, group] of groups) {
    const seen = new Set(group.map((attempt) => attempt.itemId))
    const misses = group.filter((attempt) => attempt.outcome !== 'clean').length
    const cardMs = group.reduce((sum, attempt) => sum + attempt.totalMs, 0)
    runs.push({
      deckId: deck.id,
      startedAt,
      day: group[0].day,
      answered: group.length,
      misses,
      cardMs,
      timeMs: runTime(cardMs, misses),
      complete: deck.items.every((item) => seen.has(item.id)),
    })
  }
  return runs.sort((a, b) => a.startedAt - b.startedAt)
}

/** The fastest complete run, or null if there is none. The earlier of two equal runs keeps the title. */
export function bestRun(runs: readonly Run[]): Run | null {
  let best: Run | null = null
  for (const run of runs) {
    if (run.complete && (best === null || run.timeMs < best.timeMs)) best = run
  }
  return best
}
