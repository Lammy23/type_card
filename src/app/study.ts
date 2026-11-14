import { Memory } from '../core/memory.ts'
import { Progress } from '../core/progress.ts'
import { createScheduler, type Scheduler } from '../core/scheduler.ts'
import type { Attempt } from '../core/types.ts'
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
  const [rules, attempts] = await Promise.all([scheduler, vault.store.load()])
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
