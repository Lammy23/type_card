import katex from 'katex'
import 'katex/dist/katex.min.css'
import type { PromptRenderer } from './types.ts'

/** LaTeX maths through KaTeX. Bad source is drawn in red instead of throwing. */
export const latexRenderer: PromptRenderer = {
  type: 'latex',

  async preload() {},

  show(el, { item }) {
    const src = item.prompt.type === 'latex' ? item.prompt.src : ''
    el.dataset.prompt = 'latex'
    delete el.dataset.size
    katex.render(src, el, { throwOnError: false, displayMode: false, output: 'htmlAndMathml' })
  },

  dispose() {},
}
