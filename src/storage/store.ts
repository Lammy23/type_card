import type { Attempt } from '../core/types.ts'

/**
 * Where the attempt log is kept. The log is the only thing stored: card
 * state, due dates and counts are all rebuilt from it at startup.
 */
export interface Store {
  /** Every attempt, oldest first. */
  load(): Promise<Attempt[]>
  /** Add one attempt to the end of the log. */
  append(attempt: Attempt): Promise<void>
  close(): Promise<void>
}
