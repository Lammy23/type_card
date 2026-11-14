import { useLayoutEffect, useRef } from 'react'
import type { Item, Stage } from '../core/types.ts'
import { rendererFor, type RenderSlot } from '../renderers/index.ts'

interface Props {
  item: Item
  slot: RenderSlot
  stage?: Stage
  className?: string
}

/** A place for a renderer to draw one item's prompt. */
export function PromptView({ item, slot, stage = 'recall', className }: Props) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    if (ref.current) rendererFor(item.prompt.type).show(ref.current, item, slot, stage)
  }, [item, slot, stage])

  return <span ref={ref} className={className ? `prompt ${className}` : 'prompt'} />
}
