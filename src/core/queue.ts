import type { Item, Stage } from './types.ts'

/** One showing of one item. The key is unique for the life of the queue. */
export interface Entry {
  key: number
  item: Item
  stage: Stage
}

export interface RoundProgress {
  stage: Stage
  /** Showings finished in this round. */
  done: number
  /** Showings in this round so far. Grows by one for each miss. */
  total: number
}

export type Rng = () => number

export const STAGES: readonly Stage[] = ['copy', 'cue', 'recall']

/** A missed card comes back after this many other cards. */
export const RETURN_GAP = 2

export function shuffled<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * A lesson as one line of showings: every item in Copy, then in Cue, then in
 * Recall. Copy keeps the set's order. Cue and Recall are shuffled.
 */
export class LessonQueue {
  private readonly entries: Entry[] = []
  private pos = 0
  private nextKey = 0

  constructor(items: readonly Item[], rng: Rng = Math.random) {
    let last: Item | null = null
    for (const stage of STAGES) {
      const order = stage === 'copy' ? [...items] : shuffled(items, rng)
      // Do not open a round with the card that closed the one before.
      if (last && order.length > 1 && order[0].id === last.id) {
        const swap = 1 + Math.floor(rng() * (order.length - 1))
        ;[order[0], order[swap]] = [order[swap], order[0]]
      }
      for (const item of order) this.entries.push({ key: this.nextKey++, item, stage })
      last = order.at(-1) ?? null
    }
  }

  get current(): Entry | null {
    return this.entries[this.pos] ?? null
  }

  /** The entry `offset` places from the current one: -1 is the previous card. */
  peek(offset: number): Entry | null {
    return this.entries[this.pos + offset] ?? null
  }

  /** Move to the next showing. Returns null when the lesson is over. */
  advance(): Entry | null {
    const finished = this.entries[this.pos]
    this.pos++
    const next = this.entries[this.pos]
    const after = this.entries[this.pos + 1]
    // A returned card can end a round, and the next round may open with the
    // same item. Push that one back a place when there is something to swap with.
    if (finished && next && after && next.stage !== finished.stage && next.item.id === finished.item.id) {
      if (after.stage === next.stage) {
        this.entries[this.pos] = after
        this.entries[this.pos + 1] = next
      }
    }
    return this.current
  }

  /**
   * Schedule the current item again, after RETURN_GAP other cards. It stays
   * inside its own round, so near the end of a round it comes back sooner.
   */
  returnCurrent(): void {
    const entry = this.entries[this.pos]
    if (!entry) return
    let roundEnd = this.pos + 1
    while (roundEnd < this.entries.length && this.entries[roundEnd].stage === entry.stage) roundEnd++
    const at = Math.min(this.pos + 1 + RETURN_GAP, roundEnd)
    this.entries.splice(at, 0, { key: this.nextKey++, item: entry.item, stage: entry.stage })
  }

  /** How far along each round is. */
  progress(): RoundProgress[] {
    return STAGES.map((stage) => {
      let done = 0
      let total = 0
      this.entries.forEach((entry, index) => {
        if (entry.stage !== stage) return
        total++
        if (index < this.pos) done++
      })
      return { stage, done, total }
    })
  }
}
