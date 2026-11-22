import type { PromptRenderer } from './types.ts'

/** Plain text, sized by how much of it there is. */
export const textRenderer: PromptRenderer = {
  type: 'text',

  async preload() {},

  show(el, { item }) {
    const src = item.prompt.type === 'text' ? item.prompt.src : ''
    const length = Array.from(src).length
    el.dataset.prompt = 'text'
    el.dataset.size = length <= 4 ? 'short' : length <= 18 ? 'medium' : 'long'
    el.textContent = src
  },

  dispose() {},
}
