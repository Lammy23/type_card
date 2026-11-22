import type { PromptType } from '../core/sets/types.ts'
import { imageRenderer } from './image.ts'
import { latexRenderer } from './latex.ts'
import { model3dRenderer } from './model3d.ts'
import { textRenderer } from './text.ts'
import type { PromptRenderer } from './types.ts'

export type { PromptRenderer, RenderSlot } from './types.ts'

const RENDERERS: Record<PromptType, PromptRenderer> = {
  text: textRenderer,
  latex: latexRenderer,
  image: imageRenderer,
  model3d: model3dRenderer,
}

export function rendererFor(type: PromptType): PromptRenderer {
  return RENDERERS[type]
}
