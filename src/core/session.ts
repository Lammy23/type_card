import { CardInput, type AttemptCore, type InputResult, type Miss, type Mode } from './input.ts'
import { Matcher } from './matcher.ts'
import { LessonQueue, type Entry, type Rng, type RoundProgress } from './queue.ts'
import type { Attempt, Deck, Item, Outcome, Stage } from './types.ts'

export type Slot = 'gone' | 'prev' | 'current' | 'next'

/** A card on screen and where it sits in the carousel. */
export interface SlotCard {
  key: number
  item: Item
  stage: Stage
  slot: Slot
}

/** What happened to one item in this lesson. M2 turns this into a rating. */
export interface ItemResult {
  item: Item
  cueMisses: number
  recallMisses: number
  /** The first Recall attempt, which is the one that will be graded. */
  recall: Outcome | null
}

export interface Stats {
  /** Showings finished, including Copy and returned cards. */
  cards: number
  /** Cue and Recall attempts that matched. */
  hits: number
  /** Cue and Recall attempts that did not. */
  misses: number
  /** hits / (hits + misses), or null before the first such attempt. */
  accuracy: number | null
  /** Cards per minute of active time, or null until there is enough to go on. */
  perMinute: number | null
  /** Time spent on cards, with long pauses on a single card cut short. */
  activeMs: number
}

interface SnapshotBase {
  stats: Stats
  rounds: RoundProgress[]
  results: ItemResult[]
}

export interface PlayingSnapshot extends SnapshotBase {
  status: 'playing'
  stage: Stage
  /** Cards on screen, in queue order: gone, prev, current, next. */
  cards: SlotCard[]
  item: Item
  mode: Mode
  /** The text on the answer line. */
  buffer: string
  /** The answer as displayed. Only shown in Copy and after a miss. */
  target: string
  miss: Miss | null
  /** When a waiting answer will count, in clock ms. Call tick() then. */
  pendingUntil: number | null
  /** Goes up each time a key is blocked, so the view can react. */
  rejections: number
}

export interface DoneSnapshot extends SnapshotBase {
  status: 'done'
}

export type Snapshot = PlayingSnapshot | DoneSnapshot

export interface SessionOptions {
  /** Milliseconds since the epoch. Tests pass a fake clock. */
  now?: () => number
  rng?: Rng
}

/** A pause on one card longer than this does not count against speed. */
export const IDLE_CAP_MS = 15_000
const SPEED_MIN_CARDS = 3

/**
 * One lesson: a batch of new items taken through Copy, Cue and Recall.
 * It owns the queue and the typing rules and knows nothing about the screen.
 */
export class LessonSession {
  readonly deck: Deck
  readonly attempts: Attempt[] = []

  private readonly now: () => number
  private readonly matcher: Matcher
  private readonly queue: LessonQueue
  private readonly results = new Map<string, ItemResult>()
  private readonly listeners = new Set<() => void>()

  private input: CardInput | null = null
  private cardShownAt = 0
  private rejections = 0
  private cards = 0
  private hits = 0
  private misses = 0
  private activeMs = 0
  private snapshot: Snapshot

  constructor(deck: Deck, items: readonly Item[], options: SessionOptions = {}) {
    this.deck = deck
    this.now = options.now ?? Date.now
    this.matcher = new Matcher(deck)
    this.queue = new LessonQueue(items, options.rng)
    for (const item of items) {
      this.results.set(item.id, { item, cueMisses: 0, recallMisses: 0, recall: null })
    }
    this.show(this.queue.current)
    this.snapshot = this.build()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): Snapshot => this.snapshot

  /** The answer line changed. */
  setText(text: string): void {
    if (!this.input) return
    this.apply(this.input.setText(text, this.now()))
  }

  /** Enter: check the text, or give up on this card. */
  enter(): void {
    if (!this.input) return
    this.apply(this.input.enter(this.now()))
  }

  /** Call when `pendingUntil` is reached. */
  tick(): void {
    if (!this.input) return
    this.apply(this.input.tick(this.now()))
  }

  private apply(result: InputResult): void {
    const input = this.input
    if (!input) return
    switch (result.type) {
      case 'rejected':
        this.rejections++
        break
      case 'done':
        this.record(input.item, result.attempt)
        this.leaveCard()
        break
      case 'missed':
        this.record(input.item, result.attempt)
        break
      case 'fixed':
        this.queue.returnCurrent()
        this.leaveCard()
        break
      case 'none':
        break
    }
    this.publish()
  }

  private record(item: Item, core: AttemptCore): void {
    this.attempts.push({ itemId: item.id, ts: this.now(), mode: 'lesson', ...core })
    if (core.stage === 'copy') return

    const clean = core.outcome === 'clean'
    if (clean) this.hits++
    else this.misses++

    const result = this.results.get(item.id)
    if (!result) return
    if (core.stage === 'cue') {
      if (!clean) result.cueMisses++
    } else {
      if (result.recall === null) result.recall = core.outcome
      if (!clean) result.recallMisses++
    }
  }

  private leaveCard(): void {
    this.cards++
    this.activeMs += Math.min(this.now() - this.cardShownAt, IDLE_CAP_MS)
    this.show(this.queue.advance())
  }

  private show(entry: Entry | null): void {
    this.cardShownAt = this.now()
    this.input = entry ? new CardInput(this.matcher, entry.item, entry.stage, this.cardShownAt) : null
  }

  private publish(): void {
    this.snapshot = this.build()
    for (const listener of this.listeners) listener()
  }

  private build(): Snapshot {
    const attempts = this.hits + this.misses
    const base: SnapshotBase = {
      stats: {
        cards: this.cards,
        hits: this.hits,
        misses: this.misses,
        accuracy: attempts === 0 ? null : this.hits / attempts,
        perMinute:
          this.cards < SPEED_MIN_CARDS || this.activeMs <= 0 ? null : this.cards / (this.activeMs / 60_000),
        activeMs: this.activeMs,
      },
      rounds: this.queue.progress(),
      results: [...this.results.values()].map((result) => ({ ...result })),
    }

    const input = this.input
    if (!input) return { status: 'done', ...base }

    const slots: [number, Slot][] = [
      [-2, 'gone'],
      [-1, 'prev'],
      [0, 'current'],
      [1, 'next'],
    ]
    const cards: SlotCard[] = []
    for (const [offset, slot] of slots) {
      const entry = this.queue.peek(offset)
      if (entry) cards.push({ ...entry, slot })
    }

    return {
      status: 'playing',
      ...base,
      stage: input.stage,
      cards,
      item: input.item,
      mode: input.mode,
      buffer: input.buffer,
      target: input.target,
      miss: input.miss,
      pendingUntil: input.pendingUntil,
      rejections: this.rejections,
    }
  }
}
