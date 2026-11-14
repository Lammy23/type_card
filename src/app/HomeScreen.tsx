import { BusyButton } from './BusyButton.tsx'
import { formatClock } from './format.ts'
import { canCompact, setCompact, useCompact } from './compact.ts'
import { setMuted, useMuted } from './sound.ts'
import { useEffect, useRef } from 'react'
import type { Memory } from '../core/memory.ts'
import { NEW_PER_DAY, lessonLength, newItemsLeft, statusOf, type DeckStatus } from '../core/today.ts'
import { savedProgress, type SavedSession } from '../core/session.ts'
import type { Checking } from '../core/review.ts'
import type { Deck, Stage } from '../core/types.ts'
import type { Vault } from '../vault/index.ts'
import { plural } from './format.ts'

interface Props {
  vault: Vault
  memory: Memory
  today: number
  selected: number
  /** Set when an attempt could not be written to the vault. */
  saveError: string | null
  /** Names of example sets the app has and this vault does not. */
  newExamples: string[]
  onAddExamples: () => Promise<void>
  onDeclineExamples: () => void
  /** Example sets not in this vault that are not being pushed forward: removed or turned down before. */
  missingExamples: { folder: string; name: string }[]
  onAddExample: (example: { folder: string; name: string }) => Promise<void>
  /** Names of example sets in this vault that the app has a newer copy of. */
  staleExamples: string[]
  onUpdateExamples: () => Promise<void>
  onKeepExamples: () => Promise<void>
  /** Whether to offer the files that explain the vault to an agent. */
  offerKit: boolean
  onAddKit: () => Promise<void>
  onDeclineKit: () => void
  /** The sets with items waiting to be looked over, by set id. A set with nothing waiting is absent. */
  checking: ReadonlyMap<string, Checking>
  onCheck: (deck: Deck) => void
  onSelect: (index: number) => void
  onReview: () => void
  onLearn: (deck: Deck) => void
  /** Each set's unfinished lesson, by set id. Learn takes it up where it stopped. */
  paused: ReadonlyMap<string, SavedSession>
  onPretest: (deck: Deck) => void
  onSpeedrun: (deck: Deck) => void
  onSettings: () => void
  /** Each set's best speedrun time in ms, by set id. A set with no complete run is absent. */
  bests: ReadonlyMap<string, number>
  onGrid: (deck: Deck) => void
  /** Null in the browser preview, which has no vaults to switch between. */
  onSwitchVault: (() => void) | null
}

const ROUND_NAME: Record<Stage, string> = { copy: 'Copy', cue: 'Cue', recall: 'Recall' }

/** Today's work and the sets in the vault. Everything here works from the keyboard. */
export function HomeScreen(props: Props) {
  const { newExamples, onAddExamples, onDeclineExamples, onSpeedrun, onSettings, bests } = props
  const { missingExamples, onAddExample, staleExamples, onUpdateExamples, onKeepExamples, paused } = props
  const { offerKit, onAddKit, onDeclineKit, checking, onCheck } = props
  const { vault, memory, today, selected, saveError, onSelect, onReview, onLearn, onPretest, onGrid, onSwitchVault } = props
  const muted = useMuted()
  const compact = useCompact()
  const statuses = vault.decks.map((deck) => statusOf(deck, memory, today))
  const due = statuses.reduce((sum, status) => sum + status.due.length, 0)
  const dueSets = statuses.filter((status) => status.due.length > 0).length
  const newLeft = newItemsLeft(memory, today)
  const current: DeckStatus | undefined = statuses[selected]
  /** The chosen set, when it has items waiting to be looked over. Nothing new from it is taught until then. */
  const toCheck = current && checking.has(current.deck.id) ? current.deck : null

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof HTMLInputElement) return
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      // Held down, the keys that choose a set repeat, the way a held arrow
      // runs down a list of files. A held key never starts anything twice.
      if (event.repeat && !['ArrowDown', 'ArrowUp', 'j', 'k'].includes(key)) return
      // A focused button answers Enter and Space itself. Every other key still
      // works, so clicking a button does not switch the keyboard off.
      if (event.target instanceof HTMLButtonElement && (key === 'Enter' || key === ' ')) return

      if (key === 'F2') setMuted(!muted)
      else if (key === ',') onSettings()
      else if (key === 'F3' && canCompact) void setCompact(!compact)
      else if (key === 'ArrowDown' || key === 'j') onSelect(Math.min(selected + 1, statuses.length - 1))
      else if (key === 'ArrowUp' || key === 'k') onSelect(Math.max(selected - 1, 0))
      else if (key === 'r' && due > 0) onReview()
      else if (key === 'c' && toCheck) onCheck(toCheck)
      else if (['l', 'p', 's'].includes(key) && toCheck) return
      else if (key === 'l' && current) onLearn(current.deck)
      else if (key === 'p' && current) onPretest(current.deck)
      else if (key === 's' && current) onSpeedrun(current.deck)
      else if (key === 'g' && current) onGrid(current.deck)
      else if (key === 'Enter') {
        // Enter is "the next thing to do": a set that is waiting to be checked,
        // then a lesson this set left part-way, then reviews, then new items
        // up to the day's limit.
        if (toCheck) onCheck(toCheck)
        else if (current && paused.has(current.deck.id)) onLearn(current.deck)
        else if (due > 0) onReview()
        else if (current && newLeft > 0) onLearn(current.deck)
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Keep the chosen set in view. In a small window the list is longer than the screen.
  const listRef = useRef<HTMLUListElement>(null)
  const chosen = useRef(selected)
  useEffect(() => {
    if (chosen.current === selected) return
    chosen.current = selected
    // Back at the first set, show the top of the page with it.
    if (selected === 0) document.querySelector('.home')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    else listRef.current?.querySelector('.deck[data-selected="true"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selected])

  return (
    <main className="screen home">
      <header className="masthead home-head">
        <div>
          <p className="eyebrow">Spaced repetition, typed</p>
          <h1>Type Card</h1>
        </div>
        <p className="vault-name">
          <span className="eyebrow">Vault</span>
          <span title={vault.path ?? undefined}>{vault.name}</span>
          {onSwitchVault && (
            <button type="button" className="btn" onClick={onSwitchVault}>
              Switch
            </button>
          )}
          <button type="button" className="btn btn-quiet" aria-pressed={!muted} onClick={() => setMuted(!muted)}>
            Sound {muted ? 'off' : 'on'} <kbd>F2</kbd>
          </button>
          <button type="button" className="btn btn-quiet" onClick={onSettings}>
            Settings <kbd>,</kbd>
          </button>
          {canCompact && (
            <button
              type="button"
              className="btn btn-quiet"
              aria-pressed={compact}
              title="A small window that stays above the others"
              onClick={() => void setCompact(!compact)}
            >
              {compact ? 'Full window' : 'Compact window'} <kbd>F3</kbd>
            </button>
          )}
        </p>
      </header>

      {saveError && (
        <p className="problem" role="alert">
          Progress could not be saved: {saveError}
        </p>
      )}
      {newExamples.length > 0 && (
        <div className="offer">
          <p>
            {newExamples.length === 1 ? 'A new example set came with this version: ' : 'New example sets came with this version: '}
            <b>{newExamples.join(', ')}</b>.
          </p>
          <span className="offer-actions">
            <BusyButton className="btn btn-primary" busyLabel="Adding…" onClick={onAddExamples}>
              Add to this vault
            </BusyButton>
            <button type="button" className="btn" onClick={onDeclineExamples}>
              Not now
            </button>
          </span>
        </div>
      )}
      {staleExamples.length > 0 && (
        <div className="offer">
          <p>
            This version of the app has a newer copy of <b>{staleExamples.join(', ')}</b>. Updating replaces the set's files
            with the app's copy and keeps your progress. The old files go to the Recycle Bin.
          </p>
          <span className="offer-actions">
            <BusyButton className="btn btn-primary" busyLabel="Updating…" onClick={onUpdateExamples}>
              Update
            </BusyButton>
            <BusyButton className="btn" onClick={onKeepExamples}>
              Keep mine
            </BusyButton>
          </span>
        </div>
      )}
      {offerKit && (
        <div className="offer">
          <p>
            This vault can explain itself to an agent such as Claude Code: what a set is, how to write one, and a checker
            to run. That adds <b>AGENTS.md</b> and a <b>.claude</b> folder here.
          </p>
          <span className="offer-actions">
            <BusyButton className="btn btn-primary" busyLabel="Adding…" onClick={onAddKit}>
              Add them
            </BusyButton>
            <button type="button" className="btn" onClick={onDeclineKit}>
              Not now
            </button>
          </span>
        </div>
      )}
      {vault.problems.length > 0 && (
        <div className="problem" role="alert">
          <p>Some sets could not be read:</p>
          <ul>
            {vault.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="today" aria-labelledby="today-title">
        <div className="today-text">
          <h2 id="today-title">Today</h2>
          <p className="today-count">
            {due > 0 ? (
              <>
                <b>{due}</b> to review{dueSets > 1 ? ` across ${dueSets} sets` : ''}
              </>
            ) : (
              'Nothing to review'
            )}
          </p>
          <p className="note">
            {newLeft > 0
              ? `${NEW_PER_DAY - newLeft} of ${NEW_PER_DAY} new items learned today`
              : `All ${NEW_PER_DAY} of today's new items are learned`}
          </p>
        </div>
        <button type="button" className={due > 0 && !toCheck ? 'btn btn-primary' : 'btn'} disabled={due === 0} onClick={onReview}>
          Review {due > 0 && due} <kbd>{due > 0 && !toCheck ? 'Enter' : 'R'}</kbd>
        </button>
      </section>

      {statuses.length === 0 ? (
        <p className="note">This vault has no sets yet. A set is a folder with a deck.json file in it.</p>
      ) : (
        <ul className="deck-list" aria-label="Sets" ref={listRef}>
          {statuses.map((status, index) => {
            const { deck } = status
            const total = deck.items.length
            const isSelected = index === selected
            const lesson = lessonLength(deck, status.fresh)
            const resume = paused.has(deck.id) ? savedProgress(paused.get(deck.id)!) : null
            const learnIsNext = isSelected && (resume !== null || (due === 0 && newLeft > 0))
            const waiting = checking.get(deck.id)
            return (
              <li
                key={deck.id}
                className="deck"
                data-selected={isSelected}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => onSelect(index)}
              >
                <div className="deck-head">
                  <h3>{deck.name}</h3>
                  <p className="deck-size">{plural(total, 'item')}</p>
                </div>
                {deck.description && <p className="deck-about">{deck.description}</p>}

                <div className="mastery" role="img" aria-label={`${status.learned} of ${total} learned, ${status.mastered} mastered`}>
                  <span className="mastery-mastered" style={{ width: `${(status.mastered / total) * 100}%` }} />
                  <span className="mastery-learned" style={{ width: `${((status.learned - status.mastered) / total) * 100}%` }} />
                </div>
                <p className="deck-counts">
                  <span>{status.learned} learned</span>
                  <span>{status.mastered} mastered</span>
                  <span>{status.due.length} due</span>
                  <span>{status.fresh.length} new</span>
                  {bests.has(deck.id) && <span>best run {formatClock(bests.get(deck.id) ?? 0)}</span>}
                </p>

                {waiting && (
                  <p className="deck-waiting">
                    {waiting.state === 'unseen'
                      ? 'A new set. Nothing from it is taught until you have checked it.'
                      : `${plural(waiting.waiting.size, 'item')} new or changed since you checked this set.`}
                  </p>
                )}
                {waiting ? (
                  <div className="deck-actions">
                    <button type="button" className={isSelected ? 'btn btn-primary' : 'btn'} onClick={() => onCheck(deck)}>
                      Check {plural(waiting.waiting.size, 'item')} {isSelected && <kbd>Enter</kbd>}
                    </button>
                    <button type="button" className="btn" onClick={() => onGrid(deck)}>
                      Mastery {isSelected && <kbd>G</kbd>}
                    </button>
                  </div>
                ) : (
                <div className="deck-actions">
                  <button
                    type="button"
                    className={learnIsNext ? 'btn btn-primary' : 'btn'}
                    disabled={lesson === 0 && resume === null}
                    title={resume ? 'Carry on with the lesson you left, from the card you were on' : undefined}
                    onClick={() => onLearn(deck)}
                  >
                    {resume
                      ? `Resume lesson · ${ROUND_NAME[resume.stage]} ${resume.done + 1} of ${resume.total}`
                      : lesson === 0
                        ? 'Nothing new'
                        : `Learn ${lesson} new`}
                    {isSelected && (lesson > 0 || resume) && <kbd>{learnIsNext ? 'Enter' : 'L'}</kbd>}
                  </button>
                  <button type="button" className="btn" disabled={status.untested.length === 0} onClick={() => onPretest(deck)}>
                    Pre-test {status.untested.length > 0 && status.untested.length}
                    {isSelected && status.untested.length > 0 && <kbd>P</kbd>}
                  </button>
                  <button type="button" className="btn" onClick={() => onSpeedrun(deck)}>
                    Speedrun {isSelected && <kbd>S</kbd>}
                  </button>
                  <button type="button" className="btn" onClick={() => onGrid(deck)}>
                    Mastery {isSelected && <kbd>G</kbd>}
                  </button>
                </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {missingExamples.length > 0 && (
        <div className="more-sets">
          <span className="note">Example sets not in this vault:</span>
          {missingExamples.map((example) => (
            <BusyButton key={example.folder} className="btn btn-quiet" busyLabel="Adding…" onClick={() => onAddExample(example)}>
              Add {example.name}
            </BusyButton>
          ))}
        </div>
      )}

      <p className="keys">
        <kbd>↑</kbd> <kbd>↓</kbd> or <kbd>J</kbd> <kbd>K</kbd> choose a set
        <span className="keys-gap" />
        Pre-test asks new items cold. What you already know skips its lesson. Speedrun is the whole set against the clock. Mastery is where a set is reset or removed.
      </p>
    </main>
  )
}
