import type { Attempt } from '../core/sets/types.ts'
import type { DeckOptions, Store } from './store.ts'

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
  private readonly optionsSlot: TextSlot | null
  private options: Record<string, DeckOptions> = {}
  private readonly pausedSlot: TextSlot | null
  private paused: Record<string, unknown> = {}

  constructor(slot: TextSlot | null = null, optionsSlot: TextSlot | null = null, pausedSlot: TextSlot | null = null) {
    this.slot = slot
    this.optionsSlot = optionsSlot
    this.pausedSlot = pausedSlot
    try {
      const parsed: unknown = JSON.parse(pausedSlot?.read() ?? '{}')
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) this.paused = parsed as Record<string, unknown>
    } catch {
      // A damaged copy means no lesson is waiting.
    }
    try {
      const parsed: unknown = JSON.parse(optionsSlot?.read() ?? '{}')
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) this.options = parsed as Record<string, DeckOptions>
    } catch {
      // Damaged options mean every set uses its defaults.
    }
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

  async loadOptions(): Promise<Record<string, DeckOptions>> {
    return structuredClone(this.options)
  }

  async saveOptions(deckId: string, options: DeckOptions): Promise<void> {
    if (Object.keys(options).length === 0) delete this.options[deckId]
    else this.options[deckId] = { ...options }
    this.optionsSlot?.write(JSON.stringify(this.options))
  }

  async loadPaused(): Promise<Record<string, unknown>> {
    return structuredClone(this.paused)
  }

  async savePaused(deckId: string, state: unknown): Promise<void> {
    if (state === null || state === undefined) delete this.paused[deckId]
    else this.paused[deckId] = structuredClone(state)
    this.pausedSlot?.write(JSON.stringify(this.paused))
  }

  async close(): Promise<void> {}
}
