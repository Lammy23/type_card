import type { Item } from '../core/sets/types.ts'
import type { PromptRenderer } from './types.ts'

/**
 * An image from the set's folder, at its own proportions.
 *
 * The picture is never left to size itself. Its box is worked out in CSS from
 * `--ratio`, the image's width over its height, which is read once the file
 * has loaded. An SVG with a viewBox and no width or height has proportions
 * but no size, and when the layout asked it for one it drew at 0 by 0: that
 * is how six flags went missing. A picture that cannot be loaded says so in
 * words instead of leaving a gap.
 *
 * When the item has lookalikes, the current card also shows them, smaller and
 * unnamed, beside the image. Chad and Romania cannot be told apart from one
 * picture, but side by side the darker blue is plain to see. No letters of
 * the answer are given, so it is still a full recall.
 *
 * The lookalikes are a button (`data-action="compare"`): the play screen
 * listens for it and, with its own key, sets them beside the question at the
 * same size. They stay unnamed when large too, since in a group of two the
 * other's name would give the answer away. The button never takes the focus,
 * which belongs to the answer line.
 */
export const imageRenderer: PromptRenderer = {
  type: 'image',

  async preload() {},

  show(el, { deck, item }, slot) {
    el.dataset.prompt = 'image'
    delete el.dataset.size
    const main = picture(item, 'prompt-image')

    const twins = slot === 'current' ? lookalikesOf(item, deck.items) : []
    if (twins.length === 0) {
      delete el.dataset.compare
      el.replaceChildren(main)
      return
    }

    el.dataset.compare = 'true'
    const aside = document.createElement('button')
    aside.type = 'button'
    aside.className = 'prompt-twins'
    aside.dataset.action = 'compare'
    aside.tabIndex = -1
    aside.addEventListener('mousedown', (event) => event.preventDefault())
    const label = document.createElement('span')
    label.className = 'prompt-twins-label'
    label.textContent = twins.length === 1 ? 'Not this one' : 'Not these'
    aside.append(label, ...twins)
    el.replaceChildren(main, aside)
  },

  dispose() {},
}

/** Width over height of each image seen so far, so it is only measured once. */
const ratios = new Map<string, number>()

function picture(item: Item, className: string): HTMLElement {
  const src = item.prompt.type === 'image' ? item.prompt.src : ''
  const url = item.prompt.type === 'image' ? item.prompt.url : undefined
  if (!url) return missing(src)

  const img = document.createElement('img')
  img.className = className
  // The picture is the question, so it must not be described by its answer.
  img.alt = ''
  img.draggable = false

  const known = ratios.get(url)
  if (known !== undefined) {
    img.style.setProperty('--ratio', String(known))
  } else {
    // Kept out of sight until its shape is known, so it never shows stretched.
    img.dataset.pending = 'true'
    img.addEventListener('load', () => {
      const ratio = img.naturalWidth / img.naturalHeight
      if (!Number.isFinite(ratio) || ratio <= 0) {
        img.replaceWith(missing(src))
        return
      }
      ratios.set(url, ratio)
      img.style.setProperty('--ratio', String(ratio))
      delete img.dataset.pending
    })
  }
  img.addEventListener('error', () => img.replaceWith(missing(src)))
  img.src = url
  return img
}

/** What stands in for a picture that is not there or cannot be drawn. */
function missing(src: string): HTMLElement {
  const note = document.createElement('span')
  note.className = 'prompt-missing'
  note.textContent = src ? `Picture not found: ${src}` : 'Picture not found'
  return note
}

function lookalikesOf(item: Item, items: readonly Item[]): HTMLElement[] {
  const twins: HTMLElement[] = []
  for (const id of item.lookalikes ?? []) {
    const other = items.find((candidate) => candidate.id === id)
    if (other) twins.push(picture(other, 'prompt-twin'))
  }
  return twins
}
