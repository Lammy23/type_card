import type { Deck, Item, Stage } from './types.ts'

/** An item together with the set it belongs to. A review session mixes sets. */
export interface Card {
  deck: Deck
  item: Item
}

/** A run of cards all shown in the same stage. A lesson has three. */
export interface Segment {
  stage: Stage
  cards: Card[]
}

/** One showing of one card. The key is unique for the life of the queue. */
export interface Entry {
  key: number
  card: Card
  stage: Stage
  /** Index of the segment this showing belongs to. */
  segment: number
}

export interface RoundProgress {
  stage: Stage
  /** Showings finished in this round. */
  done: number
  /** Showings in this round so far. Grows by one for each returned card. */
  total: number
}

export type Rng = () => number

export const STAGES: readonly Stage[] = ['copy', 'cue', 'recall']

/** A missed card comes back after this many other cards. */
export const RETURN_GAP = 2

export function sameCard(a: Card, b: Card): boolean {
  return a.deck.id === b.deck.id && a.item.id === b.item.id
}

export function shuffled<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Cards made from one record are kept at least this many places apart, where the session is long enough. */
export const RECORD_GAP = 4

/** Whether two cards were made from the same record of the same set. */
function sameRecord(a: Card, b: Card): boolean {
  return a.item.record !== undefined && a.item.record === b.item.record && a.deck.id === b.deck.id
}

/**
 * The same cards with those made from one record moved apart. A card that
 * shows "Ontario" and asks for its capital gives away the one that shows
 * "Toronto" and asks for its province, and any two of a record's cards prime
 * each other. Anki holds every such card back until the next day. Here they
 * stay in the session, with other cards between them. The order is otherwise
 * kept, and a list with no records in it comes back as it was.
 */
export function spreadRecords(cards: readonly Card[], gap = RECORD_GAP): Card[] {
  const waiting = [...cards]
  const out: Card[] = []
  while (waiting.length > 0) {
    const recent = out.slice(-gap)
    const clear = (card: Card) => !recent.some((placed) => sameRecord(placed, card))
    let pick = waiting.findIndex(clear)
    if (pick === -1) {
      // Nothing left is clear of the last few. Take the one whose record was placed longest ago.
      const lastSeen = (card: Card) => out.findLastIndex((placed) => sameRecord(placed, card))
      pick = waiting.reduce((best, card, index) => (lastSeen(card) < lastSeen(waiting[best]) ? index : best), 0)
    }
    out.push(...waiting.splice(pick, 1))
  }
  return out
}

/**
 * The three rounds of a lesson: every item in Copy, then in Cue, then in
 * Recall. Copy keeps the set's order. Cue and Recall are shuffled.
 */
export function lessonSegments(deck: Deck, items: readonly Item[], rng: Rng = Math.random): Segment[] {
  const cards = items.map((item) => ({ deck, item }))
  let last: Card | null = null
  return STAGES.map((stage) => {
    const order = stage === 'copy' ? [...cards] : shuffled(cards, rng)
    // Do not open a round with the card that closed the one before.
    if (last && order.length > 1 && sameCard(order[0], last)) {
      const swap = 1 + Math.floor(rng() * (order.length - 1))
      ;[order[0], order[swap]] = [order[swap], order[0]]
    }
    last = order.at(-1) ?? null
    return { stage, cards: order }
  })
}

/** A session as one line of showings, segment after segment. */
export class SessionQueue {
  private readonly entries: Entry[] = []
  private readonly stages: Stage[] = []
  private pos = 0
  private nextKey = 0

  constructor(segments: readonly Segment[]) {
    for (const segment of segments) {
      if (segment.cards.length === 0) continue
      const index = this.stages.length
      this.stages.push(segment.stage)
      for (const card of segment.cards) {
        this.entries.push({ key: this.nextKey++, card, stage: segment.stage, segment: index })
      }
    }
  }

  get current(): Entry | null {
    return this.entries[this.pos] ?? null
  }

  /** The entry `offset` places from the current one: -1 is the previous card. */
  peek(offset: number): Entry | null {
    return this.entries[this.pos + offset] ?? null
  }

  /** Move to the next showing. Returns null when the session is over. */
  advance(): Entry | null {
    const finished = this.entries[this.pos]
    this.pos++
    const next = this.entries[this.pos]
    const after = this.entries[this.pos + 1]
    // A returned card can end a round, and the next round may open with the
    // same card. Push that one back a place when there is something to swap with.
    if (finished && next && after && next.segment !== finished.segment && sameCard(next.card, finished.card)) {
      if (after.segment === next.segment) {
        this.entries[this.pos] = after
        this.entries[this.pos + 1] = next
      }
    }
    return this.current
  }

  /**
   * Schedule the current card again, after RETURN_GAP other cards. It stays
   * inside its own round, so near the end of a round it comes back sooner.
   */
  returnCurrent(): void {
    const entry = this.entries[this.pos]
    if (!entry) return
    let roundEnd = this.pos + 1
    while (roundEnd < this.entries.length && this.entries[roundEnd].segment === entry.segment) roundEnd++
    const at = Math.min(this.pos + 1 + RETURN_GAP, roundEnd)
    this.entries.splice(at, 0, { ...entry, key: this.nextKey++ })
  }

  /** How far along each round is. */
  progress(): RoundProgress[] {
    const rounds = this.stages.map((stage) => ({ stage, done: 0, total: 0 }))
    this.entries.forEach((entry, index) => {
      const round = rounds[entry.segment]
      round.total++
      if (index < this.pos) round.done++
    })
    return rounds
  }

  /** The segment being played, or the last one once the session is over. */
  get segment(): number {
    return this.current?.segment ?? Math.max(0, this.stages.length - 1)
  }

  /** The showings already finished, oldest first. */
  done(): Entry[] {
    return this.entries.slice(0, this.pos)
  }

  /** Where the showing with this key sits in the queue, or -1. */
  indexOf(key: number): number {
    return this.entries.findIndex((entry) => entry.key === key)
  }

  /** The showing at a place in the queue. */
  at(index: number): Entry | null {
    return this.entries[index] ?? null
  }

  /** The whole queue as plain data: every showing in order, and how far along it is. */
  save(): SavedQueue {
    return {
      stages: [...this.stages],
      entries: this.entries.map((entry) => ({
        deckId: entry.card.deck.id,
        itemId: entry.card.item.id,
        stage: entry.stage,
        segment: entry.segment,
      })),
      pos: this.pos,
    }
  }

  /** A queue exactly as `save` left it. `cardOf` finds each showing's card again. */
  static restore(saved: SavedQueue, cardOf: (deckId: string, itemId: string) => Card): SessionQueue {
    const queue = new SessionQueue([])
    queue.stages.push(...saved.stages)
    for (const entry of saved.entries) {
      queue.entries.push({ key: queue.nextKey++, card: cardOf(entry.deckId, entry.itemId), stage: entry.stage, segment: entry.segment })
    }
    queue.pos = Math.max(0, Math.min(saved.pos, queue.entries.length))
    return queue
  }
}

/** A queue as plain data, for keeping an unfinished lesson. */
export interface SavedQueue {
  stages: Stage[]
  entries: { deckId: string; itemId: string; stage: Stage; segment: number }[]
  /** The showing on screen when it was saved. */
  pos: number
}
