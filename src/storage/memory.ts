import type { Attempt } from '../core/types.ts'
import type { Store } from './store.ts'

/** Somewhere to keep one string, such as a localStorage key. */
export interface TextSlot {
  read(): string | null
  write(text: string): void
}

/**
 * The log held in memory. With a slot it is also written out as JSON after
 * each attempt, which is how the browser preview keeps progress between visits.
 */
export class MemoryStore implements Store {
  private readonly attempts: Attempt[] = []
  private readonly slot: TextSlot | null

  constructor(slot: TextSlot | null = null) {
    this.slot = slot
    const saved = slot?.read()
    if (saved) {
      try {
        const parsed: unknown = JSON.parse(saved)
        if (Array.isArray(parsed)) this.attempts.push(...(parsed as Attempt[]))
      } catch {
        // A damaged copy is treated as no progress, and replaced on the next save.
      }
    }
  }

  async load(): Promise<Attempt[]> {
    return [...this.attempts]
  }

  async append(attempt: Attempt): Promise<void> {
    this.attempts.push(attempt)
    this.slot?.write(JSON.stringify(this.attempts))
  }

  async removeDeck(deckId: string): Promise<void> {
    const kept = this.attempts.filter((attempt) => attempt.deckId !== deckId)
    this.attempts.length = 0
    this.attempts.push(...kept)
    this.slot?.write(JSON.stringify(this.attempts))
  }

  async close(): Promise<void> {}
}
