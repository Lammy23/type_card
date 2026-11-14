import type { Attempt } from '../core/types.ts'

/** Choices made for one set, kept in the vault beside its progress. Absent means the set's own default. */
export interface DeckOptions {
  /** How many new items a lesson takes. */
  lessonSize?: number
}

/**
 * Where the attempt log is kept. The log is the only thing stored: card
 * state, due dates and counts are all rebuilt from it at startup.
 */
export interface Store {
  /** Every attempt, oldest first. */
  load(): Promise<Attempt[]>
  /** Add one attempt to the end of the log. */
  append(attempt: Attempt): Promise<void>
  /** Erase every attempt on one set. There is no undo. */
  removeDeck(deckId: string): Promise<void>
  /** The options chosen for each set, by set id. */
  loadOptions(): Promise<Record<string, DeckOptions>>
  /** Replace the options for one set. Empty options go back to the set's defaults. */
  saveOptions(deckId: string, options: DeckOptions): Promise<void>
  close(): Promise<void>
}
