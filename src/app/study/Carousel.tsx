import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { SlotCard } from '../../core/study/session.ts'
import { shortcuts } from '../../settings.ts'
import { describe } from '../../shortcuts.ts'
import { PromptView } from './PromptView.tsx'
import { centreOf, isPicture, twinsOf } from './slides.ts'

/**
 * The previous, current and next cards. Each card keeps its element as it
 * moves, so a change of slot is a CSS transition and not a redraw.
 *
 * `pictures` says the sitting has pictures somewhere in it: images or 3D
 * models. Those are drawn without a card and need a taller stage. `models`
 * says some are 3D, which have a size of their own, set in Settings.
 *
 * The cards either side are placed from the width of the one in the middle,
 * whatever their own width, so a review that mixes words, pictures and
 * models at any size keeps the same gap on both sides and nothing overlaps.
 *
 * `comparing` sets a picture's lookalikes beside it at its own size, instead
 * of small. It holds for every such picture until it is turned off.
 *
 * `scale`, when given, draws every card at that one size, in the same box,
 * whatever its kind (see `sharedScale`).
 */
export function Carousel({
  cards,
  pictures,
  models = false,
  comparing = false,
  scale = null,
  expanded = false,
}: {
  cards: SlotCard[]
  pictures: boolean
  models?: boolean
  comparing?: boolean
  scale?: number | null
  expanded?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const centre = centreOf(cards, comparing)
  const current = cards.find((card) => card.slot === 'current')
  const vars: Record<string, number> = {}
  if (centre === 'pair' && current) vars['--twins'] = twinsOf(current.item)
  if (scale !== null) vars['--shared-scale'] = scale
  const style = Object.keys(vars).length > 0 ? (vars as CSSProperties) : undefined

  // The lookalikes are drawn by the image renderer, so their button is told here whether it is pressed.
  useLayoutEffect(() => {
    const button = ref.current?.querySelector<HTMLButtonElement>(".slide[data-slot='current'] [data-action='compare']")
    if (!button) return
    button.setAttribute('aria-pressed', String(comparing))
    button.title = `${comparing ? 'Make small again' : 'Compare side by side'} (${describe(shortcuts().compare)})`
  })

  return (
    <div
      ref={ref}
      className="carousel"
      data-pictures={pictures || undefined}
      data-models={models || undefined}
      data-current={centre}
      data-shared={scale !== null || undefined}
      data-expanded={expanded || undefined}
      style={style}
    >
      {cards.map((card) => {
        const behind = card.slot === 'prev' || card.slot === 'gone'
        return (
          <div
            key={card.key}
            className="slide"
            data-slot={card.slot}
            data-bare={isPicture(card.item.prompt) || undefined}
            data-model={card.item.prompt.type === 'model3d' || undefined}
            aria-hidden={card.slot !== 'current'}
          >
            <PromptView
              deck={card.deck}
              item={card.item}
              slot={card.slot === 'gone' ? 'prev' : card.slot}
              stage={card.stage}
            />
            {/* What is wanted, when the set says: "Capital" under a province's name. */}
            {!behind && card.item.ask && <span className="slide-ask">{card.item.ask}</span>}
            {/* The answer is only put on the page once the card has been done. */}
            {behind && <span className="slide-answer">{card.item.answers[0]}</span>}
          </div>
        )
      })}
    </div>
  )
}
