import type { SlotCard } from '../core/session.ts'
import { PromptView } from './PromptView.tsx'

/**
 * The previous, current and next cards. Each card keeps its element as it
 * moves, so a change of slot is a CSS transition and not a redraw.
 */
export function Carousel({ cards }: { cards: SlotCard[] }) {
  return (
    <div className="carousel">
      {cards.map((card) => {
        const behind = card.slot === 'prev' || card.slot === 'gone'
        return (
          <div key={card.key} className="slide" data-slot={card.slot} aria-hidden={card.slot !== 'current'}>
            <PromptView item={card.item} slot={card.slot === 'gone' ? 'prev' : card.slot} stage={card.stage} />
            {/* The answer is only put on the page once the card has been done. */}
            {behind && <span className="slide-answer">{card.item.answers[0]}</span>}
          </div>
        )
      })}
    </div>
  )
}
