import { useLayoutEffect, useRef } from 'react'
import type { Deck, Item, Stage } from '../../core/sets/types.ts'
import { rendererFor, type RenderSlot } from '../../renderers/index.ts'

interface Props {
  deck: Deck
  item: Item
  slot: RenderSlot
  stage?: Stage
  className?: string
}

/** A place for a renderer to draw one item's prompt. */
export function PromptView({ deck, item, slot, stage = 'recall', className }: Props) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    if (ref.current) rendererFor(item.prompt.type).show(ref.current, { deck, item }, slot, stage)
    // The prompt is replaced when the question is edited, so it is watched as well as the item.
  }, [deck, item, item.prompt, slot, stage])

  return <span ref={ref} className={className ? `prompt ${className}` : 'prompt'} />
}
