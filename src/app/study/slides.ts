import type { SlotCard } from '../../core/study/session.ts'
import type { Item, Prompt, StudyMode } from '../../core/sets/types.ts'

/** Words and formulas go on a card. A picture stands on its own. */
export function isPicture(prompt: Prompt): boolean {
  return prompt.type === 'image' || prompt.type === 'model3d'
}

/** The kinds of prompt that each have a size of their own in Settings: cards of words and formulas, pictures, 3D models. */
export type SizeKind = 'card' | 'image' | 'model'

export function sizeKindOf(prompt: Prompt): SizeKind {
  return prompt.type === 'image' ? 'image' : prompt.type === 'model3d' ? 'model' : 'card'
}

/**
 * The one scale every card of a sitting is drawn at, or null to leave each
 * kind at its own size. A review that mixes kinds draws them all at the
 * largest of their sizes, in the same box: then a word, a picture and a model
 * are as wide as each other and sit the same distance apart. Lessons and
 * reviews of one kind keep each kind's own size.
 */
export function sharedScale(kind: StudyMode, prompts: Iterable<Prompt>, scales: Readonly<Record<SizeKind, number>>): number | null {
  if (kind !== 'review') return null
  const kinds = new Set<SizeKind>()
  for (const prompt of prompts) kinds.add(sizeKindOf(prompt))
  if (kinds.size < 2) return null
  return Math.max(...[...kinds].map((size) => scales[size]))
}

/** How many "Not this one" pictures an item shows beside its own when it is asked. */
export function twinsOf(item: Item): number {
  return item.prompt.type === 'image' ? (item.lookalikes?.length ?? 0) : 0
}

/**
 * What stands in the middle of the carousel: a card of words, a picture, a
 * 3D model, or a picture with its lookalikes set beside it at the same size.
 * Its width is what the cards either side are placed from.
 */
export type Centre = 'card' | 'image' | 'model' | 'pair'

export function centreOf(cards: readonly SlotCard[], comparing: boolean): Centre {
  const item = cards.find((card) => card.slot === 'current')?.item
  if (!item) return 'card'
  if (item.prompt.type === 'model3d') return 'model'
  if (item.prompt.type !== 'image') return 'card'
  return comparing && twinsOf(item) > 0 ? 'pair' : 'image'
}
