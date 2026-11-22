import { editDistance, nearSlack } from './distance.ts'
import { normalizer, type Normalize } from './fold.ts'
import { ALL_RULES, spellings, type SpellingRule } from './spelling.ts'
import type { Deck, Item, MissOutcome } from '../sets/types.ts'

/**
 * What the text means while it is still being typed.
 * `now` can be acted on at once. `pause` means the text also begins a longer
 * answer, so it only counts after Enter or a short pause.
 */
export type Live =
  | { kind: 'none' }
  | { kind: 'match'; settle: 'now' | 'pause' }
  | { kind: 'confusion'; other: Item; settle: 'now' | 'pause' }

/** What the text means once Enter is pressed. */
export type Verdict =
  | { outcome: 'clean' }
  | { outcome: Exclude<MissOutcome, 'confusion'> }
  | { outcome: 'confusion'; other: Item }

const NONE: Live = { kind: 'none' }

/**
 * Compares typed text with the accepted answers of every item in a set.
 *
 * In a set of records an item is only ever compared with the items of its own
 * kind of card. "Quebec" answers four kinds of card about Quebec, and none of
 * those is a mix-up with another. Nor should the capital "Quebec City" make
 * the province wait for a pause on a card that asks for provinces.
 */
export class Matcher {
  readonly normalize: Normalize
  /** False for sets where case, accents and punctuation carry meaning. */
  readonly folding: boolean
  private readonly instantMixups: boolean
  private readonly keysById = new Map<string, string[]>()
  private readonly entries: { key: string; item: Item }[] = []

  /** `spelling` is the short spellings that are on. All of them, unless told otherwise. */
  constructor(deck: Pick<Deck, 'items' | 'fold' | 'mixups'>, options: { spelling?: ReadonlySet<SpellingRule> } = {}) {
    this.folding = deck.fold
    this.normalize = normalizer(deck.fold)
    this.instantMixups = deck.mixups === 'instant'
    const rules = options.spelling ?? ALL_RULES
    for (const item of deck.items) {
      const forms = item.answers.flatMap((answer) => spellings(answer, rules))
      const keys = [...new Set(forms.map(this.normalize).filter(Boolean))]
      this.keysById.set(item.id, keys)
      for (const key of keys) this.entries.push({ key, item })
    }
  }

  /** The item's accepted answers, normalised. */
  keys(item: Item): string[] {
    return this.keysById.get(item.id) ?? []
  }

  /** Judge text that is still being typed. Never reports a wrong answer. */
  live(item: Item, text: string): Live {
    const typed = this.normalize(text)
    if (!typed) return NONE
    const own = this.keys(item)

    if (own.includes(typed)) {
      // Niger must not be accepted the instant it is typed if Nigeria is in
      // the set: the person may be on their way to the wrong answer.
      const beginsSibling = this.entries.some(
        (e) => e.item.id !== item.id && e.item.card === item.card && isProperPrefix(typed, e.key) && !own.includes(e.key),
      )
      // Nor must Bosnia cut off someone typing Bosnia and Herzegovina: a short
      // answer that begins a longer one of the same item waits as well.
      const beginsLonger = own.some((key) => isProperPrefix(typed, key))
      return { kind: 'match', settle: beginsSibling || beginsLonger ? 'pause' : 'now' }
    }

    if (!this.instantMixups) return NONE
    const other = this.ownerOf(typed, item)
    if (!other) return NONE
    // Still on the way to the right answer: `niger` while the card is Nigeria.
    if (own.some((key) => key.startsWith(typed))) return NONE
    const beginsAnother = this.entries.some(
      (e) => e.item.id !== other.id && e.item.card === item.card && isProperPrefix(typed, e.key),
    )
    return { kind: 'confusion', other, settle: beginsAnother ? 'pause' : 'now' }
  }

  /** Judge text when Enter is pressed. */
  check(item: Item, text: string): Verdict {
    const typed = this.normalize(text)
    if (!typed) return { outcome: 'blank' }
    const own = this.keys(item)
    if (own.includes(typed)) return { outcome: 'clean' }

    const other = this.ownerOf(typed, item)
    if (other) return { outcome: 'confusion', other }

    const near = own.some((key) => editDistance(typed, key) <= nearSlack(Array.from(key).length))
    return { outcome: near ? 'near' : 'wrong' }
  }

  private ownerOf(key: string, except: Item): Item | null {
    return this.entries.find((e) => e.key === key && e.item.id !== except.id && e.item.card === except.card)?.item ?? null
  }
}

function isProperPrefix(prefix: string, whole: string): boolean {
  return whole.length > prefix.length && whole.startsWith(prefix)
}
