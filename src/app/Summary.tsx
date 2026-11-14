import type { CardResult, DoneSnapshot } from '../core/session.ts'
import type { Outcome, Rating } from '../core/types.ts'
import { PromptView } from './PromptView.tsx'
import { formatDue, formatDuration, formatPercent, formatSpeed, plural } from './format.ts'

/** What the summary offers next. Enter runs the primary, N the secondary. */
export interface SummaryActions {
  primary: { label: string; run: () => void }
  secondary?: { label: string; run: () => void }
}

interface Props {
  snapshot: DoneSnapshot
  title: string
  today: number
  actions: SummaryActions
  onExit: () => void
}

const OUTCOME_LABEL: Record<Outcome, string> = {
  clean: 'clean',
  near: 'near miss',
  wrong: 'wrong',
  blank: 'did not know',
  confusion: 'mixed up',
}

const RATING_LABEL: Record<Rating, string> = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' }

const HEADLINE = { lesson: 'Lesson complete', review: 'Reviews done', pretest: 'Pre-test done' } as const

/** Shown when the last card is done: what happened, and what it means for the schedule. */
export function Summary({ snapshot, title, today, actions, onExit }: Props) {
  const { stats, kind } = snapshot
  // Leaving early means some cards were never reached. They are not part of the story.
  const reached = snapshot.results.filter((result) => result.recall !== null || result.cueMisses > 0 || kind === 'lesson')
  const missed = reached.filter((result) => result.cueMisses + result.recallMisses > 0)
  const known = reached.filter((result) => result.rating === 'easy')
  // A long pre-test would bury the useful part, so it lists only what needs a lesson.
  const rows = kind === 'pretest' ? missed : reached

  return (
    <section className="summary" aria-labelledby="summary-title">
      <header className="summary-head">
        <p className="eyebrow">{title}</p>
        <h2 id="summary-title">{HEADLINE[kind]}</h2>
      </header>

      <dl className="stats stats-large">
        <div>
          <dt>Time</dt>
          <dd>{formatDuration(stats.activeMs)}</dd>
        </div>
        <div>
          <dt>Speed</dt>
          <dd>{formatSpeed(stats.perMinute)}</dd>
        </div>
        <div>
          <dt>Accuracy</dt>
          <dd>{formatPercent(stats.accuracy)}</dd>
        </div>
        {kind === 'pretest' ? (
          <div>
            <dt>Already known</dt>
            <dd>
              {known.length} of {reached.length}
            </dd>
          </div>
        ) : (
          <div>
            <dt>Items missed</dt>
            <dd>
              {missed.length} of {reached.length}
            </dd>
          </div>
        )}
      </dl>

      {kind === 'pretest' && (
        <p className="note">
          {known.length > 0 && `${plural(known.length, 'item')} you knew ${known.length === 1 ? 'is' : 'are'} graded Easy and will not need a lesson. `}
          {missed.length > 0
            ? `${plural(missed.length, 'item')} below will come up in lessons.`
            : reached.length > 0 && 'Nothing here needs a lesson.'}
        </p>
      )}

      {rows.length > 0 && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col">Answer</th>
                {kind === 'lesson' && <th scope="col">Cue</th>}
                <th scope="col">{kind === 'lesson' ? 'First Recall attempt' : 'First attempt'}</th>
                {kind !== 'pretest' && <th scope="col">Grade</th>}
                {kind !== 'pretest' && <th scope="col">Next review</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((result) => (
                <tr key={`${result.deck.id}/${result.item.id}`}>
                  <th scope="row">
                    <PromptView deck={result.deck} item={result.item} slot="inline" />
                  </th>
                  <td className="num">{result.item.answers[0]}</td>
                  {kind === 'lesson' && <td data-tone={result.cueMisses ? 'hard' : 'good'}>{cueLabel(result)}</td>}
                  <td data-tone={toneOf(result.recall)}>{result.recall ? OUTCOME_LABEL[result.recall] : '–'}</td>
                  {kind !== 'pretest' && (
                    <td>
                      {result.rating ? (
                        <span className={`chip chip-${result.rating}`}>{RATING_LABEL[result.rating]}</span>
                      ) : (
                        <span className="note">{result.recall ? 'practice' : '–'}</span>
                      )}
                    </td>
                  )}
                  {kind !== 'pretest' && <td>{formatDue(result.due, today)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="summary-actions">
        <button type="button" className="btn btn-primary" onClick={actions.primary.run}>
          {actions.primary.label} <kbd>Enter</kbd>
        </button>
        {actions.secondary && (
          <button type="button" className="btn" onClick={actions.secondary.run}>
            {actions.secondary.label} <kbd>N</kbd>
          </button>
        )}
        {actions.primary.label !== 'Home' && (
          <button type="button" className="btn" onClick={onExit}>
            Home <kbd>Esc</kbd>
          </button>
        )}
      </div>
    </section>
  )
}

function cueLabel(result: CardResult): string {
  if (result.cueMisses === 0) return 'clean'
  return result.cueMisses === 1 ? '1 miss' : `${result.cueMisses} misses`
}

function toneOf(outcome: Outcome | null): string | undefined {
  if (outcome === null) return undefined
  if (outcome === 'clean') return 'good'
  return outcome === 'near' ? 'hard' : 'again'
}
