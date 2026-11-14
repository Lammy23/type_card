import type { Deck, Item, Stage } from '../core/types.ts'

/**
 * Where a prompt is being drawn. The three carousel positions come from the
 * plan. `inline` is for a prompt named inside a sentence or a table row.
 */
export type RenderSlot = 'prev' | 'current' | 'next' | 'inline'

/**
 * Draws one type of prompt. Image and 3D prompts plug in here later: they are
 * the ones that need `preload` (one scene, many targets) and care about the
 * slot and stage (a second view in Recall).
 */
export interface PromptRenderer {
  readonly type: string
  /** Load whatever the whole set shares, once, before its first card. */
  preload(deck: Deck): Promise<void>
  /** Draw the item's prompt into `el`, replacing what was there. */
  show(el: HTMLElement, item: Item, slot: RenderSlot, stage: Stage): void
  /** Let go of anything `preload` took. */
  dispose(): void
}
