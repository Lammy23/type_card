/** A study day starts at 04:00, so a session that runs past midnight stays in one day. */
export const ROLLOVER_HOUR = 4

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

/**
 * The study day a moment falls in, as a whole number that goes up by one each
 * local day. Only differences between two of these numbers mean anything.
 */
export function dayOf(ts: number): number {
  const shifted = new Date(ts - ROLLOVER_HOUR * HOUR_MS)
  return Math.round(Date.UTC(shifted.getFullYear(), shifted.getMonth(), shifted.getDate()) / DAY_MS)
}

/**
 * A fixed moment standing for a study day, for libraries that want a Date.
 * Using the same hour every day keeps the gaps between days whole.
 */
export function dateOfDay(day: number): Date {
  return new Date(day * DAY_MS + DAY_MS / 2)
}
