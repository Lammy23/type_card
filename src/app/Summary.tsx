import type { DoneSnapshot, ItemResult } from '../core/session.ts'
import type { Outcome } from '../core/types.ts'
import { PromptView } from './PromptView.tsx'
import { formatDuration, formatPercent, formatSpeed } from './format.ts'

interface Props {
  snapshot: DoneSnapshot
  title: string
  onExit: () => void
  onReplay: () => void
  onNextLesson: (() => void) | null
}

const OUTCOME_LABEL: Record<Outcome, string> = {
  clean: 'clean',
  near: 'near miss',
  wrong: 'wrong',
  blank: 'did not know',
  confusion: 'mixed up',
}

/** Shown when the last card is done. Ratings join this table in M2. */
export function Summary({ snapshot, title, onExit, onReplay, onNextLesson }: Props) {
  const { stats, results } = snapshot
  const missed = results.filter((result) => result.cueMisses + result.recallMisses > 0).length

  return (
    <section className="summary" aria-labelledby="summary-title">
      <header className="summary-head">
        <p className="eyebrow">{title}</p>
        <h2 id="summary-title">Lesson complete</h2>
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
        <div>
          <dt>Items missed</dt>
          <dd>
            {missed} of {results.length}
          </dd>
        </div>
      </dl>

      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Answer</th>
              <th scope="col">Cue</th>
              <th scope="col">First Recall attempt</th>
            </tr>
          </thead>
          <tbody>
            {results.map((result) => (
              <tr key={result.item.id}>
                <th scope="row">
                  <PromptView item={result.item} slot="inline" />
                </th>
                <td className="num">{result.item.answers[0]}</td>
                <td data-tone={result.cueMisses ? 'hard' : 'good'}>{cueLabel(result)}</td>
                <td data-tone={toneOf(result.recall)}>{result.recall ? OUTCOME_LABEL[result.recall] : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="summary-actions">
        {onNextLesson && (
          <button type="button" className="btn btn-primary" onClick={onNextLesson}>
            Next lesson <kbd>Enter</kbd>
          </button>
        )}
        <button type="button" className={onNextLesson ? 'btn' : 'btn btn-primary'} onClick={onReplay}>
          Again <kbd>{onNextLesson ? 'R' : 'Enter'}</kbd>
        </button>
        <button type="button" className="btn" onClick={onExit}>
          Sets <kbd>Esc</kbd>
        </button>
      </div>
    </section>
  )
}

function cueLabel(result: ItemResult): string {
  if (result.cueMisses === 0) return 'clean'
  return result.cueMisses === 1 ? '1 miss' : `${result.cueMisses} misses`
}

function toneOf(outcome: Outcome | null): string | undefined {
  if (outcome === null) return undefined
  if (outcome === 'clean') return 'good'
  return outcome === 'near' ? 'hard' : 'again'
}
