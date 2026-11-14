import type { SlotCard } from '../core/session.ts'
import type { Prompt } from '../core/types.ts'
import { PromptView } from './PromptView.tsx'

/** Words and formulas go on a card. A picture stands on its own. */
export function isPicture(prompt: Prompt): boolean {
  return prompt.type === 'image' || prompt.type === 'model3d'
}

/**
 * The previous, current and next cards. Each card keeps its element as it
 * moves, so a change of slot is a CSS transition and not a redraw.
 *
 * `pictures` says the sitting has pictures somewhere in it: images or 3D
 * models. Those are drawn without a card and need a taller stage. `models`
 * says some are 3D, which have a size of their own, set in Settings.
 */
export function Carousel({ cards, pictures, models = false }: { cards: SlotCard[]; pictures: boolean; models?: boolean }) {
  return (
    <div className="carousel" data-pictures={pictures || undefined} data-models={models || undefined}>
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
