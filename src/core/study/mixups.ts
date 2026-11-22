import type { Attempt, Deck, Item } from '../sets/types.ts'

/**
 * Two items of a set whose answers have been typed for each other. The pair
 * has no direction: Chad typed for Romania and Romania typed for Chad are the
 * same confusion, and both are counted here.
 */
export interface Mixup {
  /** The pair, in the set's own order. */
  a: Item
  b: Item
  /** Times `b`'s answer was typed when `a` was shown, and the other way round. */
  aAsB: number
  bAsA: number
  total: number
  /** The study day it last happened. */
  lastDay: number
}

/**
 * Every pair that has been mixed up in a set, worst first. Among pairs mixed
 * up equally often, the most recent comes first. Items that have since left
 * the set are skipped.
 */
export function mixupsOf(attempts: readonly Attempt[], deck: Pick<Deck, 'id' | 'items'>): Mixup[] {
  const order = new Map(deck.items.map((item, index) => [item.id, index]))
  const pairs = new Map<string, Mixup>()

  for (const attempt of attempts) {
    if (attempt.deckId !== deck.id || attempt.outcome !== 'confusion' || !attempt.confusedWith) continue
    const shown = order.get(attempt.itemId)
    const typed = order.get(attempt.confusedWith)
    if (shown === undefined || typed === undefined || shown === typed) continue

    const [first, second] = shown < typed ? [shown, typed] : [typed, shown]
    const key = `${first}:${second}`
    const pair = pairs.get(key) ?? { a: deck.items[first], b: deck.items[second], aAsB: 0, bAsA: 0, total: 0, lastDay: attempt.day }
    if (shown === first) pair.aAsB++
    else pair.bAsA++
    pair.total++
    pair.lastDay = Math.max(pair.lastDay, attempt.day)
    pairs.set(key, pair)
  }

  return [...pairs.values()].sort((x, y) => y.total - x.total || y.lastDay - x.lastDay)
}
