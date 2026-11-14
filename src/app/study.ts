import { Memory } from '../core/memory.ts'
import { Progress } from '../core/progress.ts'
import { createScheduler, type Scheduler } from '../core/scheduler.ts'
import type { Attempt, Deck } from '../core/types.ts'
import type { DeckOptions } from '../storage/store.ts'
import type { Vault } from '../vault/index.ts'

/** An open vault together with the progress rebuilt from its log. */
export interface Study {
  vault: Vault
  progress: Progress
  /** The whole attempt log, oldest first, kept up to date as cards are played. Speedrun times and mix-ups are read from it. */
  log: Attempt[]
}

let scheduler: Promise<Scheduler> | null = null

/**
 * Read a vault's attempt log and replay it into today's state. From here on
 * every attempt is judged in memory at once and written to the log behind it.
 */
export async function openStudy(vault: Vault, onSaveError: (message: string) => void): Promise<Study> {
  scheduler ??= createScheduler()
  const [rules, attempts, options] = await Promise.all([scheduler, vault.store.load(), vault.store.loadOptions()])
  for (const deck of vault.decks) applyOptions(deck, options[deck.id] ?? {})
  const memory = Memory.replay(rules, vault.decks, attempts)
  const log = [...attempts]
  const progress = new Progress(memory, (attempt) => {
    log.push(attempt)
    vault.store.append(attempt).catch((error: unknown) => {
      onSaveError(error instanceof Error ? error.message : String(error))
    })
  })
  return { vault, progress, log }
}

/** The lesson size each set's own files ask for, before any choice made in the app. */
const fileLessonSize = new WeakMap<Deck, number>()

/** What a set's files say, whatever has been chosen since. */
export function defaultLessonSize(deck: Deck): number {
  return fileLessonSize.get(deck) ?? deck.lessonSize
}

/** Put a set's chosen options into effect. Options left out go back to the set's defaults. */
export function applyOptions(deck: Deck, options: DeckOptions): void {
  if (!fileLessonSize.has(deck)) fileLessonSize.set(deck, deck.lessonSize)
  deck.lessonSize = options.lessonSize ?? defaultLessonSize(deck)
}

/** The smallest and largest lesson a set can be given. */
export const LESSON_SIZES = { min: 1, max: 50 } as const
