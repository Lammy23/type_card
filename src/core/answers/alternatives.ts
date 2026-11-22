import { fold } from './fold.ts'
import type { Item } from '../sets/types.ts'

/**
 * The kinds of other answer a set can accept beside its main one.
 *
 * - `short`: a shortening of the full name, such as Bosnia for Bosnia and
 *   Herzegovina, or initials such as UK. Someone who expects to type the
 *   whole name may find these surprising.
 * - `other`: a different name, such as Burma for Myanmar or Holland for the
 *   Netherlands, or another place that shares the prompt.
 */
export type AlternativeKind = 'short' | 'other'

/** Small words left out of initials: the A in USA is America, not "of". */
const MINOR = new Set(['of', 'the', 'and', 'de', 'du', 'des', 'la', 'le', 'et'])

function initials(name: string): string {
  return name
    .split(/[\s-]+/)
    .filter((word) => word && !MINOR.has(word.toLowerCase()))
    .map((word) => fold(word).charAt(0))
    .join('')
}

/** Whether every letter of `short` appears in `full`, in order: Faroes in Faroe Islands. */
function within(short: string, full: string): boolean {
  let at = 0
  for (const char of full) if (char === short[at]) at++
  return at === short.length
}

/** What kind of other answer `alternative` is, judged against the item's other answers. */
export function kindOf(alternative: string, item: Item): AlternativeKind {
  const short = fold(alternative)
  if (!short) return 'other'
  for (const answer of item.answers) {
    if (answer === alternative) continue
    const full = fold(answer)
    if (full.length > short.length && full.includes(short)) return 'short'
    // A clipped name keeps its first letter and the rest in order: Falklands, Northern Marianas.
    if (full.length > short.length && short[0] === full[0] && within(short, full)) return 'short'
    // Initials are written in capitals: UK, USA, DRC. A short word is not taken for them.
    if (/^[A-Z]{2,6}$/.test(alternative.replace(/[^A-Za-z]/g, '')) && initials(answer) === short) return 'short'
  }
  return 'other'
}

/** An item's answers beyond the first, each with its kind. */
export function alternativesOf(item: Item): { answer: string; kind: AlternativeKind }[] {
  return item.answers.slice(1).map((answer) => ({ answer, kind: kindOf(answer, item) }))
}
