import type { ReactNode } from 'react'
import { savedProgress, type SavedSession } from '../../core/study/session.ts'
import type { Checking } from '../../core/study/review.ts'
import { lessonLength, type DeckStatus } from '../../core/study/today.ts'
import type { Deck, Stage } from '../../core/sets/types.ts'
import { BusyButton } from '../../lammy-kit/BusyButton.tsx'
import { plural } from './format.ts'
import { Button } from '../../lammy-kit/ui/button.tsx'

/** Something the app has to say or offer, with what can be done about it. */
export interface Notice {
  id: string
  text: ReactNode
  /** Whether it is something that went wrong, not something on offer. */
  problem?: boolean
  actions?: { label: string; busyLabel?: string; run: () => void | Promise<void> }[]
}

interface Props {
  statuses: readonly DeckStatus[]
  /** The sets with items waiting to be looked over, by set id. */
  checking: ReadonlyMap<string, Checking>
  /** Each set's unfinished lesson, by set id. */
  paused: ReadonlyMap<string, SavedSession>
  /** How many more new items today's limit allows, and the limit. */
  newLeft: number
  newLimit: number
  notices: readonly Notice[]
  onOpen: (deck: Deck) => void
  onReview: () => void
  onReviewSet: (deck: Deck) => void
  onLearn: (deck: Deck) => void
  onCheck: (deck: Deck) => void
  /** For a folder of the sidebar: its name in place of Today. */
  title?: string
  /** For a folder: what is said beside what is due, in place of today's new items. */
  summary?: ReactNode
  /** For a folder: its own actions, beside Review. */
  extra?: ReactNode
}

export const ROUND_NAME: Record<Stage, string> = { copy: 'Copy', cue: 'Cue', recall: 'Recall' }

/**
 * Today: what there is to do, in the order it is best done. Reviews that are
 * due, lessons left part-way, sets waiting to be checked, then new lessons.
 * A folder of the sidebar is shown the same way, for its own sets.
 */
export function TodayPane({ statuses, checking, paused, newLeft, newLimit, notices, onOpen, onReview, onReviewSet, onLearn, onCheck, title = 'Today', summary, extra }: Props) {
  const due = statuses.filter((status) => status.due.length > 0)
  const total = due.reduce((sum, status) => sum + status.due.length, 0)
  const resumable = statuses.flatMap((status) => {
    const saved = paused.get(status.deck.id)
    const at = saved ? savedProgress(saved) : null
    return at ? [{ status, at }] : []
  })
  const waiting = statuses.flatMap((status) => {
    const state = checking.get(status.deck.id)
    return state ? [{ status, state }] : []
  })
  const fresh = statuses.filter((status) => !checking.has(status.deck.id) && !paused.has(status.deck.id) && lessonLength(status.deck, status.fresh) > 0)

  const row = (deck: Deck, how: string, action: string, run: () => void) => (
    <li key={deck.id}>
      <Button variant="chrome" type="button" className="row-name" onClick={() => onOpen(deck)}>
        {deck.name}
      </Button>
      <span className="row-how">{how}</span>
      <Button variant="quiet" onClick={run}>
        {action}
      </Button>
    </li>
  )

  return (
    <main className="screen today-pane" data-arrow-nav="focus">
      <header className="pane-head">
        <div>
          <h1>{title}</h1>
          <p className="pane-meta">
            <span>{total > 0 ? `${total} due in ${plural(due.length, 'set')}` : 'Nothing due'}</span>
            <span>
              {summary ?? (
                <>
                  {Math.max(0, newLimit - newLeft)} of {newLimit} new items learned
                </>
              )}
            </span>
          </p>
        </div>
        {(total > 0 || extra) && (
          <div className="pane-actions">
            {extra}
            {total > 0 && (
              <Button variant="primary" onClick={onReview}>
                Review {total}
              </Button>
            )}
          </div>
        )}
      </header>

      <div className="pane-body pane-body-ruled">
        {notices.length > 0 && (
          <section className="group" aria-label="Notices">
            <ul className="rows">
              {notices.map((notice) => (
                <li key={notice.id} className="notice" data-problem={notice.problem || undefined} role={notice.problem ? 'alert' : undefined}>
                  <span className="notice-text">{notice.text}</span>
                  {notice.actions?.map((action, index) => (
                    <BusyButton key={action.label} variant={index === 0 ? 'default' : 'quiet'} busyLabel={action.busyLabel} onClick={action.run}>
                      {action.label}
                    </BusyButton>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        )}
        {due.length > 0 && (
          <section className="group">
            <h2 className="eyebrow">Due</h2>
            <ul className="rows">{due.map((status) => row(status.deck, `${status.due.length} due`, 'Review', () => onReviewSet(status.deck)))}</ul>
          </section>
        )}
        {resumable.length > 0 && (
          <section className="group">
            <h2 className="eyebrow">Left part-way</h2>
            <ul className="rows">
              {resumable.map(({ status, at }) => row(status.deck, `lesson, ${ROUND_NAME[at.stage]} ${at.done + 1} of ${at.total}`, 'Resume', () => onLearn(status.deck)))}
            </ul>
          </section>
        )}
        {waiting.length > 0 && (
          <section className="group">
            <h2 className="eyebrow">To check</h2>
            <ul className="rows">
              {waiting.map(({ status, state }) =>
                row(
                  status.deck,
                  state.state === 'unseen' ? `new set, ${plural(state.waiting.size, 'item')}` : `${plural(state.waiting.size, 'item')} new or changed`,
                  'Check',
                  () => onCheck(status.deck),
                ),
              )}
            </ul>
          </section>
        )}
        {fresh.length > 0 && (
          <section className="group">
            <h2 className="eyebrow">New</h2>
            <ul className="rows">
              {fresh.map((status) => row(status.deck, `${status.fresh.length} new`, `Learn ${lessonLength(status.deck, status.fresh)}`, () => onLearn(status.deck)))}
            </ul>
          </section>
        )}
        {statuses.length === 0 && <p className="note">This vault has no sets yet. A set is a folder with a deck.json file in it.</p>}
      </div>
    </main>
  )
}
