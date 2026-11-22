import type { Live, Matcher } from './matcher.ts'
import type { Item, MissOutcome, Outcome, Stage } from '../sets/types.ts'

/**
 * `copy` and `fix` are guided: the answer is on screen and wrong keys are
 * blocked. `free` accepts any text and judges it on a match or on Enter.
 */
export type Mode = 'copy' | 'free' | 'fix'

/** How long an answer that also begins a longer answer waits before it counts. */
export const PAUSE_MS = 600

/** The part of an attempt the input engine knows. The session adds the rest. */
export interface AttemptCore {
  stage: Stage
  outcome: Outcome
  typed: string
  confusedWith: string | null
  firstKeyMs: number | null
  totalMs: number
  keystrokes: number
  backspaces: number
}

export interface Miss {
  outcome: MissOutcome
  /** The item whose answer was typed, for a mix-up. */
  other: Item | null
  typed: string
}

export type InputResult =
  /** Nothing to act on. The buffer may have changed. */
  | { type: 'none' }
  /** A wrong key was blocked in a guided mode. */
  | { type: 'rejected' }
  /** The card is finished: the copy was completed or the text matched. */
  | { type: 'done'; attempt: AttemptCore }
  /** The attempt failed. The card now shows the answer and waits for a retype. */
  | { type: 'missed'; attempt: AttemptCore; miss: Miss }
  /** The answer was retyped after a miss. */
  | { type: 'fixed' }

const NOTHING: InputResult = { type: 'none' }

/**
 * The typing rules for one showing of one card. It holds no timers and reads
 * no clock: the caller passes the time in, which keeps it testable.
 */
export class CardInput {
  readonly item: Item
  readonly stage: Stage
  /** The answer as displayed: the first accepted answer. */
  readonly target: string

  private matcher: Matcher
  private currentMode: Mode
  private text = ''
  private missed: Miss | null = null
  private pending: { live: Live; due: number } | null = null

  /** Guided modes track progress through the normalised answer. */
  private readonly targetKey: string
  private typedKey = ''

  private readonly shownAt: number
  private firstKeyAt: number | null = null
  private keystrokes = 0
  private backspaces = 0
  private readonly maxLength: number

  /**
   * With auto-check on, the card moves on the moment the text is right. Off,
   * nothing is judged until Enter: not a match, not a mix-up, and not the end
   * of a copied answer either.
   */
  private readonly autoCheck: boolean

  constructor(matcher: Matcher, item: Item, stage: Stage, now: number, options: { autoCheck?: boolean } = {}) {
    this.autoCheck = options.autoCheck ?? true
    this.matcher = matcher
    this.item = item
    this.stage = stage
    const shown = item.answers[0] ?? ''
    this.target = matcher.folding ? shown.trim() : matcher.normalize(shown)
    this.targetKey = matcher.normalize(this.target)
    this.currentMode = stage === 'copy' ? 'copy' : 'free'
    this.shownAt = now
    const longest = Math.max(...item.answers.map((answer) => answer.length))
    this.maxLength = Math.max(32, longest * 2)
  }

  get mode(): Mode {
    return this.currentMode
  }

  /** The text on the answer line. */
  get buffer(): string {
    return this.text
  }

  /** Set after a failed attempt, while the answer is being retyped. */
  get miss(): Miss | null {
    return this.missed
  }

  /** When a waiting answer will count, if nothing else is typed first. */
  get pendingUntil(): number | null {
    return this.pending?.due ?? null
  }

  /** The answer line changed to `text`. */
  setText(text: string, now: number): InputResult {
    if (text === this.text) return NOTHING
    if (this.firstKeyAt === null) this.firstKeyAt = now
    return this.currentMode === 'free' ? this.typeFree(text, now) : this.typeGuided(text, now)
  }

  /** Enter was pressed: check the text, or give up if there is none. */
  enter(now: number): InputResult {
    if (this.currentMode !== 'free') {
      // A guided answer typed out in full waits here when auto-check is off.
      if (this.text !== this.target) return NOTHING
      if (this.currentMode === 'fix') return { type: 'fixed' }
      return { type: 'done', attempt: this.attempt('clean', null, now) }
    }
    const verdict = this.matcher.check(this.item, this.text)
    if (verdict.outcome === 'clean') return this.finish(now)
    return this.fail(verdict.outcome, 'other' in verdict ? verdict.other : null, now)
  }

  /** Time has passed. Settles an answer that was waiting out its pause. */
  tick(now: number): InputResult {
    if (!this.pending || now < this.pending.due) return NOTHING
    return this.settle(this.pending.live, now)
  }

  private typeFree(text: string, now: number): InputResult {
    const next = Array.from(text).slice(0, this.maxLength).join('')
    if (next === this.text) return NOTHING
    if (next.length < this.text.length) this.backspaces++
    else this.keystrokes += Math.max(1, Array.from(next).length - Array.from(this.text).length)
    this.text = next
    this.pending = null
    if (!this.autoCheck) return NOTHING

    const live = this.matcher.live(this.item, next)
    if (live.kind === 'none') return NOTHING
    if (live.settle === 'pause') {
      this.pending = { live, due: now + PAUSE_MS }
      return NOTHING
    }
    return this.settle(live, now)
  }

  private settle(live: Live, now: number): InputResult {
    this.pending = null
    if (live.kind === 'match') return this.finish(now)
    if (live.kind === 'confusion') return this.fail('confusion', live.other, now)
    return NOTHING
  }

  private typeGuided(text: string, now: number): InputResult {
    // The buffer is always correct so far, so deleting or editing it does nothing.
    if (text.length <= this.text.length || !text.startsWith(this.text)) return NOTHING
    let rejected = false
    for (const char of text.slice(this.text.length)) {
      this.keystrokes++
      if (!this.acceptGuided(char)) {
        rejected = true
        break
      }
    }
    if (this.text === this.target && this.autoCheck) {
      if (this.currentMode === 'fix') return { type: 'fixed' }
      return { type: 'done', attempt: this.attempt('clean', null, now) }
    }
    return rejected ? { type: 'rejected' } : NOTHING
  }

  /**
   * Try one typed character against the answer on screen. With folding on,
   * spaces and punctuation are optional: they can be typed, or skipped by
   * typing the next letter. With folding off every character must be typed.
   */
  private acceptGuided(char: string): boolean {
    if (!this.matcher.folding) {
      const next = this.text + char.normalize('NFC')
      if (!this.target.startsWith(next)) return false
      this.text = next
      return true
    }

    const normalize = this.matcher.normalize
    const add = normalize(char)

    if (add === '') {
      const next = charAt(this.target, this.text.length)
      if (next === '' || normalize(next) !== '') return false
      this.text += next
      return true
    }

    if (!this.targetKey.startsWith(this.typedKey + add)) return false
    this.typedKey += add

    // Reveal the shortest stretch of the answer that covers what was typed.
    let end = this.text.length
    while (end < this.target.length && normalize(this.target.slice(0, end)).length < this.typedKey.length) {
      end += charAt(this.target, end).length
    }
    this.text = this.typedKey === this.targetKey ? this.target : this.target.slice(0, end)
    return true
  }

  private finish(now: number): InputResult {
    this.pending = null
    return { type: 'done', attempt: this.attempt('clean', null, now) }
  }

  /**
   * Take up a card again in the middle of a miss: the answer is showing and
   * waiting to be retyped. The miss itself was recorded when it happened.
   */
  resumeFix(miss: Miss): void {
    this.missed = miss
    this.currentMode = 'fix'
    this.text = ''
    this.typedKey = ''
    this.pending = null
  }

  private fail(outcome: MissOutcome, other: Item | null, now: number): InputResult {
    const attempt = this.attempt(outcome, other, now)
    this.missed = { outcome, other, typed: this.text }
    this.currentMode = 'fix'
    this.text = ''
    this.typedKey = ''
    this.pending = null
    return { type: 'missed', attempt, miss: this.missed }
  }

  private attempt(outcome: Outcome, other: Item | null, now: number): AttemptCore {
    return {
      stage: this.stage,
      outcome,
      typed: this.text,
      confusedWith: other?.id ?? null,
      firstKeyMs: this.firstKeyAt === null ? null : Math.max(0, this.firstKeyAt - this.shownAt),
      totalMs: Math.max(0, now - this.shownAt),
      keystrokes: this.keystrokes,
      backspaces: this.backspaces,
    }
  }
}

/** The whole character at a UTF-16 index, so surrogate pairs stay together. */
function charAt(text: string, index: number): string {
  const code = text.codePointAt(index)
  return code === undefined ? '' : String.fromCodePoint(code)
}
