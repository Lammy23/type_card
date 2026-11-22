import type { Card } from '../core/study/queue.ts'
import type { Deck, Stage } from '../core/sets/types.ts'

/**
 * Where a prompt is being drawn. The three carousel positions come from the
 * plan. `inline` is for a prompt named inside a sentence or a table row.
 */
export type RenderSlot = 'prev' | 'current' | 'next' | 'inline'

/**
 * Draws one type of prompt. 3D prompts are the ones that use `preload` (one
 * scene, many targets) and `stage` (a second view in Recall).
 */
export interface PromptRenderer {
  readonly type: string
  /** Load whatever the whole set shares, once, before its first card. */
  preload(deck: Deck): Promise<void>
  /** Draw the card's prompt into `el`, replacing what was there. */
  show(el: HTMLElement, card: Card, slot: RenderSlot, stage: Stage): void
  /**
   * Turn the prompt drawn in `el` as the pointer drags across it, by `dx` and
   * `dy` pixels. Only prompts with depth have this.
   */
  turn?(el: HTMLElement, dx: number, dy: number): void
  /** Let go of anything `preload` took. */
  dispose(): void
}
