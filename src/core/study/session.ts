import { CardInput, type AttemptCore, type InputResult, type Miss, type Mode } from '../answers/input.ts'
import { Matcher } from '../answers/matcher.ts'
import type { Recorded, Recorder } from './progress.ts'
import { SessionQueue, type Card, type Entry, type RoundProgress, type SavedQueue, type Segment } from './queue.ts'
import type { SpellingRule } from '../answers/spelling.ts'
import type { Attempt, Deck, Item, MissOutcome, Outcome, Rating, Stage, StudyMode } from '../sets/types.ts'

export type Slot = 'gone' | 'prev' | 'current' | 'next'

/** A card on screen and where it sits in the carousel. */
export interface SlotCard extends Card {
  key: number
  stage: Stage
  slot: Slot
}

/** A card already done in this session, as it can be looked back at. */
export interface PastCard extends Card {
  key: number
  stage: Stage
  /** How the showing went: its first attempt. Null if it was done before the session was taken up again. */
  outcome: Outcome | null
  /** What was typed on that attempt. */
  typed: string | null
  /** The grade it gave, if it was graded. */
  rating: Rating | null
}

/** What happened to one item in this session. */
export interface CardResult extends Card {
  cueMisses: number
  recallMisses: number
  /** The first Recall attempt of the session. */
  recall: Outcome | null
  /** The grade given in this session. Null if every attempt was study or practice. */
  rating: Rating | null
  /** The study day the item is next due, once it has ever been graded. */
  due: number | null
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
  kind: StudyMode
  stats: Stats
  rounds: RoundProgress[]
  /** Index into `rounds` of the round being played. */
  round: number
  /** One entry for each item that has had a Cue or Recall attempt, or was planned. */
  results: CardResult[]
}

export interface PlayingSnapshot extends SnapshotBase {
  status: 'playing'
  stage: Stage
  /** Cards on screen, in queue order: gone, prev, current, next. */
  cards: SlotCard[]
  deck: Deck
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
  /** When the current card appeared, in clock ms. A speedrun's clock runs from here. */
  shownAt: number
}

export interface DoneSnapshot extends SnapshotBase {
  status: 'done'
}

export type Snapshot = PlayingSnapshot | DoneSnapshot

export interface SessionPlan {
  kind: StudyMode
  segments: Segment[]
  /**
   * Whether a missed card comes back until it is typed cleanly. A pre-test
   * turns this off: a miss there sends the item to a lesson instead.
   */
  returnMisses: boolean
}

export interface SessionOptions {
  /** Judges and stores attempts. */
  recorder: Recorder
  /** Milliseconds since the epoch. Tests pass a fake clock. */
  now?: () => number
  /** Move on as soon as the text is right. Off, every card waits for Enter. Defaults to on. */
  autoCheck?: boolean
  /** The short spellings that are on, such as St for Saint. All of them, unless told otherwise. */
  spelling?: ReadonlySet<SpellingRule>
  /** Pick up a session left unfinished, exactly where it stopped. Its plan must come from `restorePlan`. */
  restore?: SavedSession
}

/**
 * An unfinished session as plain data, so it can be kept in the vault and
 * taken up again later, even after the app has been closed.
 */
export interface SavedSession {
  version: 1
  kind: StudyMode
  returnMisses: boolean
  queue: SavedQueue
  stats: { cards: number; hits: number; misses: number; activeMs: number }
  results: {
    deckId: string
    itemId: string
    cueMisses: number
    recallMisses: number
    recall: Outcome | null
    rating: Rating | null
    due: number | null
  }[]
  /** The card on screen had been missed, and its answer was waiting to be retyped. */
  fixing: { outcome: MissOutcome; otherId: string | null; typed: string } | null
  /** When it was saved, in ms since the epoch. */
  savedAt: number
}

/**
 * The plan a saved session was playing, with its cards found again in the
 * sets as they are now. Null if a set or an item it needs is gone: then the
 * session cannot be taken up and a fresh one is better.
 */
export function restorePlan(saved: SavedSession, decks: readonly Deck[]): SessionPlan | null {
  if (saved.version !== 1 || saved.queue.entries.length === 0) return null
  if (saved.queue.pos >= saved.queue.entries.length) return null
  const cards: Card[] = []
  for (const entry of saved.queue.entries) {
    const deck = decks.find((candidate) => candidate.id === entry.deckId)
    const item = deck?.items.find((candidate) => candidate.id === entry.itemId)
    if (!deck || !item) return null
    cards.push({ deck, item })
  }
  const segments: Segment[] = saved.queue.stages.map((stage, index) => ({
    stage,
    cards: cards.filter((_, at) => saved.queue.entries[at].segment === index),
  }))
  return { kind: saved.kind, segments, returnMisses: saved.returnMisses }
}

/** Where a saved session stands: the round on screen and how far into it. */
export function savedProgress(saved: SavedSession): { stage: Stage; done: number; total: number } | null {
  const at = saved.queue.entries[saved.queue.pos]
  if (!at) return null
  const inRound = saved.queue.entries.filter((entry) => entry.segment === at.segment)
  const before = saved.queue.entries.slice(0, saved.queue.pos).filter((entry) => entry.segment === at.segment)
  return { stage: at.stage, done: before.length, total: inRound.length }
}

/** Where each card around the one in the middle sits in the carousel, by its offset in the queue. */
const SLOTS: readonly [number, Slot][] = [
  [-2, 'gone'],
  [-1, 'prev'],
  [0, 'current'],
  [1, 'next'],
]

/** A pause on one card longer than this does not count against speed. */
export const IDLE_CAP_MS = 15_000
const SPEED_MIN_CARDS = 3

/**
 * One sitting: a lesson, a review or a pre-test. It owns the queue and the
 * typing rules and knows nothing about the screen.
 */
export class Session {
  readonly plan: SessionPlan
  readonly attempts: Attempt[] = []

  private readonly now: () => number
  private readonly autoCheck: boolean
  private readonly spelling: ReadonlySet<SpellingRule> | undefined
  private readonly recorder: Recorder
  private readonly queue: SessionQueue
  private readonly matchers = new Map<string, Matcher>()
  private readonly results = new Map<string, CardResult>()
  private readonly listeners = new Set<() => void>()

  /** How each showing went, by its key: its first attempt. */
  private readonly outcomes = new Map<number, { outcome: Outcome; typed: string; rating: Rating | null }>()
  private input: CardInput | null = null
  private cardShownAt = 0
  /** When the session began. A speedrun's attempts carry it, which is how the log tells runs apart. */
  private readonly startedAt: number
  private rejections = 0
  private cards = 0
  private hits = 0
  private misses = 0
  private activeMs = 0
  private snapshot: Snapshot

  constructor(plan: SessionPlan, options: SessionOptions) {
    this.plan = plan
    this.now = options.now ?? Date.now
    this.recorder = options.recorder
    this.autoCheck = options.autoCheck ?? true
    this.spelling = options.spelling
    const restore = options.restore
    const cards = new Map<string, Card>()
    for (const segment of plan.segments) {
      for (const card of segment.cards) if (!cards.has(resultKey(card))) cards.set(resultKey(card), card)
    }
    this.queue = restore
      ? SessionQueue.restore(restore.queue, (deckId, itemId) => {
          const card = cards.get(keyOf(deckId, itemId))
          if (!card) throw new Error(`the saved session needs ${deckId}/${itemId}, which its plan does not have`)
          return card
        })
      : new SessionQueue(plan.segments)
    this.startedAt = this.now()
    for (const card of cards.values()) {
      this.results.set(resultKey(card), { ...card, cueMisses: 0, recallMisses: 0, recall: null, rating: null, due: null })
    }
    if (restore) {
      for (const saved of restore.results) {
        const result = this.results.get(keyOf(saved.deckId, saved.itemId))
        if (!result) continue
        result.cueMisses = saved.cueMisses
        result.recallMisses = saved.recallMisses
        result.recall = saved.recall
        result.rating = saved.rating
        result.due = saved.due
      }
      this.cards = restore.stats.cards
      this.hits = restore.stats.hits
      this.misses = restore.stats.misses
      this.activeMs = restore.stats.activeMs
    }
    this.show(this.queue.current)
    const current = this.queue.current
    const fixing = restore?.fixing
    if (fixing && this.input && current) {
      const other = fixing.otherId === null ? null : (current.card.deck.items.find((item) => item.id === fixing.otherId) ?? null)
      this.input.resumeFix({ outcome: fixing.outcome, other, typed: fixing.typed })
    }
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

  /** Everything needed to take this session up again, or null once it is over. */
  save(): SavedSession | null {
    if (!this.input || !this.queue.current) return null
    const miss = this.input.mode === 'fix' ? this.input.miss : null
    return {
      version: 1,
      kind: this.plan.kind,
      returnMisses: this.plan.returnMisses,
      queue: this.queue.save(),
      stats: { cards: this.cards, hits: this.hits, misses: this.misses, activeMs: this.activeMs },
      results: [...this.results.values()].map(({ deck, item, cueMisses, recallMisses, recall, rating, due }) => ({
        deckId: deck.id,
        itemId: item.id,
        cueMisses,
        recallMisses,
        recall,
        rating,
        due,
      })),
      fixing: miss ? { outcome: miss.outcome, otherId: miss.other?.id ?? null, typed: miss.typed } : null,
      savedAt: this.now(),
    }
  }

  /** Call when `pendingUntil` is reached. */
  tick(): void {
    if (!this.input) return
    this.apply(this.input.tick(this.now()))
  }

  private apply(result: InputResult): void {
    const entry = this.queue.current
    if (!this.input || !entry) return
    switch (result.type) {
      case 'rejected':
        this.rejections++
        break
      case 'done':
        this.note(entry, this.record(entry.card, result.attempt))
        this.leaveCard()
        break
      case 'missed':
        this.note(entry, this.record(entry.card, result.attempt))
        break
      case 'fixed':
        if (this.plan.returnMisses) this.queue.returnCurrent()
        this.leaveCard()
        break
      case 'none':
        break
    }
    this.publish()
  }

  /** Remember how a showing went, for looking back at it. A retyped answer after a miss does not change that. */
  private note(entry: Entry, recorded: Recorded): void {
    if (this.outcomes.has(entry.key)) return
    const { outcome, typed } = recorded.attempt
    this.outcomes.set(entry.key, { outcome, typed, rating: recorded.rating })
  }

  private record(card: Card, core: AttemptCore): Recorded {
    const run = this.plan.kind === 'speedrun' ? this.startedAt : null
    const recorded: Recorded = this.recorder.record(card, this.plan.kind, core, this.now(), run)
    this.attempts.push(recorded.attempt)
    if (core.stage === 'copy') return recorded

    const clean = core.outcome === 'clean'
    if (clean) this.hits++
    else this.misses++

    const result = this.results.get(resultKey(card))
    if (!result) return recorded
    if (core.stage === 'cue') {
      if (!clean) result.cueMisses++
    } else {
      if (result.recall === null) result.recall = core.outcome
      if (!clean) result.recallMisses++
      if (recorded.rating) result.rating = recorded.rating
    }
    result.due = recorded.state?.due ?? null
    return recorded
  }

  /**
   * The cards done so far in the round being played, oldest first. They can
   * be looked at, not answered again. Looking back stops at the start of the
   * round: in Recall, a card from Cue or Copy would show the answer to a
   * question still to be asked.
   */
  history(): PastCard[] {
    const round = this.queue.current?.segment
    if (round === undefined) return []
    return this.queue.done().filter((entry) => entry.segment === round).map((entry) => {
      const how = this.outcomes.get(entry.key)
      return {
        ...entry.card,
        key: entry.key,
        stage: entry.stage,
        outcome: how?.outcome ?? null,
        typed: how?.typed ?? null,
        rating: how?.rating ?? null,
      }
    })
  }

  /**
   * The carousel as it would stand with the showing `key` in the middle: for
   * looking back at a card already done. Null if there is no such showing in
   * the round being played.
   */
  cardsAround(key: number): SlotCard[] | null {
    const at = this.queue.indexOf(key)
    const round = this.queue.current?.segment
    if (at < 0 || this.queue.at(at)?.segment !== round) return null
    return this.slotsAround(at)
  }

  /**
   * The cards beside the showing at a place in the queue. Those behind it
   * come only from its own round, so a new round never opens with the last
   * round's card, and its answer, still in view.
   */
  private slotsAround(at: number): SlotCard[] {
    const round = this.queue.at(at)?.segment
    const cards: SlotCard[] = []
    for (const [offset, slot] of SLOTS) {
      const entry = this.queue.at(at + offset)
      if (!entry || (offset < 0 && entry.segment !== round)) continue
      cards.push({ ...entry.card, key: entry.key, stage: entry.stage, slot })
    }
    return cards
  }

  /**
   * Take up changes made to the sets' items since the session began: a new
   * answer, clue or prompt. The card on screen starts again with an empty
   * answer line. A miss being retyped stays a miss, now with the new answer.
   */
  refresh(): void {
    this.matchers.clear()
    const entry = this.queue.current
    if (entry && this.input) {
      const miss = this.input.mode === 'fix' ? this.input.miss : null
      this.input = new CardInput(this.matcherFor(entry.card.deck), entry.card.item, entry.stage, this.cardShownAt, {
        autoCheck: this.autoCheck,
      })
      if (miss) this.input.resumeFix(miss)
    }
    this.publish()
  }

  private leaveCard(): void {
    this.cards++
    this.activeMs += Math.min(this.now() - this.cardShownAt, IDLE_CAP_MS)
    this.show(this.queue.advance())
  }

  private show(entry: Entry | null): void {
    this.cardShownAt = this.now()
    this.input = entry
      ? new CardInput(this.matcherFor(entry.card.deck), entry.card.item, entry.stage, this.cardShownAt, { autoCheck: this.autoCheck })
      : null
  }

  private matcherFor(deck: Deck): Matcher {
    let matcher = this.matchers.get(deck.id)
    if (!matcher) {
      matcher = new Matcher(deck, { spelling: this.spelling })
      this.matchers.set(deck.id, matcher)
    }
    return matcher
  }

  private publish(): void {
    this.snapshot = this.build()
    for (const listener of this.listeners) listener()
  }

  private build(): Snapshot {
    const attempts = this.hits + this.misses
    const base: SnapshotBase = {
      kind: this.plan.kind,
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
      round: this.queue.segment,
      results: [...this.results.values()].map((result) => ({ ...result })),
    }

    const input = this.input
    const current = this.queue.current
    if (!input || !current) return { status: 'done', ...base }

    return {
      status: 'playing',
      ...base,
      stage: input.stage,
      cards: this.slotsAround(this.queue.indexOf(current.key)),
      deck: current.card.deck,
      item: input.item,
      mode: input.mode,
      shownAt: this.cardShownAt,
      buffer: input.buffer,
      target: input.target,
      miss: input.miss,
      pendingUntil: input.pendingUntil,
      rejections: this.rejections,
    }
  }
}

function resultKey(card: Card): string {
  return keyOf(card.deck.id, card.item.id)
}

function keyOf(deckId: string, itemId: string): string {
  return `${deckId}\u0000${itemId}`
}
