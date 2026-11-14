import type { PromptType } from '../core/types.ts'
import { latexRenderer } from './latex.ts'
import { textRenderer } from './text.ts'
import type { PromptRenderer } from './types.ts'

export type { PromptRenderer, RenderSlot } from './types.ts'

const RENDERERS: Record<PromptType, PromptRenderer> = {
  text: textRenderer,
  latex: latexRenderer,
}

export function rendererFor(type: PromptType): PromptRenderer {
  return RENDERERS[type]
}
