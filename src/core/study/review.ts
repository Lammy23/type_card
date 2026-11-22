import type { ItemFields } from '../sets/edit.ts'
import { hashText } from './hash.ts'
import type { Item } from '../sets/types.ts'

/**
 * Checking a set before it is studied.
 *
 * A set can be written by an agent, and an agent can state a wrong fact with
 * confidence. A typing app would then drill it in. So a set the person has
 * not looked over is not taught: it waits, shown as a table of every item,
 * until they approve it. Approval is kept for each item as a stamp of what
 * the item said at the time, so that when a set's files change later, only
 * the items that are new or different wait again.
 */

/** What each approved item said when it was approved: item id to stamp. */
export type Approved = Record<string, string>

/** Why an item is waiting: it was not there when the set was approved, or it has changed since. */
export type Waiting = 'new' | 'changed'

export interface Checking {
  /**
   * `unseen`: the set has never been approved. `changed`: it has, and some of
   * its items are new or different since. `approved`: nothing is waiting.
   */
  state: 'unseen' | 'changed' | 'approved'
  /** The items that wait, by id. */
  waiting: Map<string, Waiting>
}

/** A stamp of everything an item teaches: what is shown, what is accepted, and what is said about it. */
export function stampOf(fields: ItemFields): string {
  const { prompt } = fields
  const shown = prompt.type === 'model3d' ? [prompt.type, prompt.targets, prompt.views ?? null] : [prompt.type, prompt.src]
  return hashText(JSON.stringify([fields.answers, shown, fields.clue ?? null, fields.explain ?? null]))
}

/** The stamps that approving every item of a set, as it stands, would keep. */
export function stampsOf(items: readonly Item[], fieldsOf: (item: Item) => ItemFields): Approved {
  return Object.fromEntries(items.map((item) => [item.id, stampOf(fieldsOf(item))]))
}

/** Where a set stands, given what was approved before. `approved` is undefined for a set never approved. */
export function checkingOf(items: readonly Item[], fieldsOf: (item: Item) => ItemFields, approved: Approved | undefined): Checking {
  const waiting = new Map<string, Waiting>()
  for (const item of items) {
    const before = approved?.[item.id]
    if (before === undefined) waiting.set(item.id, 'new')
    else if (before !== stampOf(fieldsOf(item))) waiting.set(item.id, 'changed')
  }
  if (approved === undefined) return { state: 'unseen', waiting }
  return { state: waiting.size > 0 ? 'changed' : 'approved', waiting }
}
