import type { ItemEdit } from '../core/sets/edit.ts'
import type { Approved } from '../core/study/review.ts'
import type { Attempt, NewOrder } from '../core/sets/types.ts'

/** Choices made for one set, kept in the vault beside its progress. Absent means the set's own default. */
export interface DeckOptions {
  /** How many new items a lesson takes. */
  lessonSize?: number
  /** Whether new items come in the set's order or at random. */
  newOrder?: NewOrder
  /** Other answers this set no longer accepts, by item id. The first answer of an item is always accepted. */
  turnedOff?: Record<string, string[]>
  /** Changes made to questions in the app, by item id, laid over the set's files. */
  edits?: Record<string, ItemEdit>
  /**
   * What each item said when the person approved it, by item id. Absent for a
   * set that has never been approved, which is not the same as an empty one.
   */
  approved?: Approved
  /**
   * The folder of the sidebar the set is kept in, by its name. Absent for a
   * set at the top of the list. A folder is there while a set is in it.
   */
  group?: string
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
  /** Each set's unfinished lesson, as it was saved, by set id. */
  loadPaused(): Promise<Record<string, unknown>>
  /** Keep a set's unfinished lesson, replacing any before it. Null forgets it. */
  savePaused(deckId: string, state: unknown): Promise<void>
  close(): Promise<void>
}
