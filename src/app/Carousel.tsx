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
 * models. Those are drawn without a card and need a taller stage.
 */
export function Carousel({ cards, pictures }: { cards: SlotCard[]; pictures: boolean }) {
  return (
    <div className="carousel" data-pictures={pictures || undefined}>
      {cards.map((card) => {
        const behind = card.slot === 'prev' || card.slot === 'gone'
        return (
          <div
            key={card.key}
            className="slide"
            data-slot={card.slot}
            data-bare={isPicture(card.item.prompt) || undefined}
            aria-hidden={card.slot !== 'current'}
          >
            <PromptView
              deck={card.deck}
              item={card.item}
              slot={card.slot === 'gone' ? 'prev' : card.slot}
              stage={card.stage}
            />
            {/* The answer is only put on the page once the card has been done. */}
            {behind && <span className="slide-answer">{card.item.answers[0]}</span>}
          </div>
        )
      })}
    </div>
  )
}
