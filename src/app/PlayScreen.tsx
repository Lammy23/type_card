import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { LessonSession, type PlayingSnapshot } from '../core/session.ts'
import type { Deck, Item, Stage } from '../core/types.ts'
import { AnswerLine } from './AnswerLine.tsx'
import { Carousel } from './Carousel.tsx'
import { PromptView } from './PromptView.tsx'
import { Summary } from './Summary.tsx'
import { formatPercent, formatSpeed } from './format.ts'

interface Props {
  deck: Deck
  lesson: number
  lessonCount: number
  items: Item[]
  onExit: () => void
  onReplay: () => void
  /** Null on the set's last lesson. */
  onNextLesson: (() => void) | null
  /** Called once, when the last card of the lesson is done. */
  onFinished: () => void
}

const STAGE_NAME: Record<Stage, string> = { copy: 'Copy', cue: 'Cue', recall: 'Recall' }

/** One lesson, played on the keyboard alone. */
export function PlayScreen({ deck, lesson, lessonCount, items, onExit, onReplay, onNextLesson, onFinished }: Props) {
  const [session] = useState(() => new LessonSession(deck, items))
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const inputRef = useRef<HTMLInputElement>(null)
  const done = snapshot.status === 'done'

  const finished = useEffectEvent(onFinished)
  useEffect(() => {
    if (done) finished()
  }, [done])

  // An answer that also begins a longer answer counts after a short pause.
  const pendingUntil = snapshot.status === 'playing' ? snapshot.pendingUntil : null
  useEffect(() => {
    if (pendingUntil === null) return
    let timer = 0
    const wait = () => {
      timer = window.setTimeout(() => {
        if (Date.now() >= pendingUntil) session.tick()
        else wait()
      }, Math.max(0, pendingUntil - Date.now()))
    }
    wait()
    return () => window.clearTimeout(timer)
  }, [pendingUntil, session])

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onExit()
      return
    }
    if (!done) {
      // Whatever has focus, typing goes to the answer line.
      if (document.activeElement !== inputRef.current) inputRef.current?.focus()
      return
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.target instanceof HTMLButtonElement) return
    if (event.key === 'Enter') {
      event.preventDefault()
      ;(onNextLesson ?? onReplay)()
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault()
      onReplay()
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener, true)
    return () => window.removeEventListener('keydown', listener, true)
  }, [])

  const title = `${deck.name} · Lesson ${lesson + 1} of ${lessonCount}`

  return (
    <main className="screen play">
      <header className="play-head">
        <button type="button" className="btn" tabIndex={-1} onClick={onExit}>
          <kbd>Esc</kbd> Sets
        </button>
        <h1 className="play-title">{title}</h1>
        <dl className="stats">
          <div>
            <dt>Speed</dt>
            <dd>{formatSpeed(snapshot.stats.perMinute)}</dd>
          </div>
          <div>
            <dt>Accuracy</dt>
            <dd>{formatPercent(snapshot.stats.accuracy)}</dd>
          </div>
        </dl>
      </header>

      <ol className="rounds" aria-label="Progress">
        {snapshot.rounds.map((round, index) => {
          const active = snapshot.status === 'playing' && snapshot.stage === round.stage
          const state = active ? 'active' : round.done >= round.total ? 'done' : 'todo'
          return (
            <li key={round.stage} data-state={state} aria-current={active ? 'step' : undefined}>
              <span className="round-name">
                <span className="round-number">{index + 1}</span> {STAGE_NAME[round.stage]}
              </span>
              <span className="round-count">
                {active ? round.done + 1 : round.done} / {round.total}
              </span>
              <span className="round-bar">
                <span style={{ width: `${(round.done / round.total) * 100}%` }} />
              </span>
            </li>
          )
        })}
      </ol>

      {snapshot.status === 'playing' ? (
        <form
          className="pad"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault()
            session.enter()
          }}
        >
          <Carousel cards={snapshot.cards} />
          <AnswerLine snapshot={snapshot} />
          <Message snapshot={snapshot} />
          <input
            ref={inputRef}
            className="pad-input"
            type="text"
            inputMode="text"
            autoFocus
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Type the answer. Press Enter to check, or when you do not know."
            value={snapshot.buffer}
            onChange={(event) => session.setText(event.target.value)}
            onKeyDown={(event) => {
              // The caret always sits at the end of the line.
              if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
                event.preventDefault()
              }
            }}
          />
          <p className="pad-hint">{hintFor(snapshot)}</p>
        </form>
      ) : (
        <Summary
          snapshot={snapshot}
          title={title}
          onExit={onExit}
          onReplay={onReplay}
          onNextLesson={onNextLesson}
        />
      )}
    </main>
  )
}

function hintFor(snapshot: PlayingSnapshot): string {
  if (snapshot.mode === 'fix') return 'Type the answer to carry on'
  if (snapshot.mode === 'copy') return 'Type the answer shown'
  return 'Enter to check, or when you do not know'
}

/** The line under the answer: a clue while studying, the explanation after a miss. */
function Message({ snapshot }: { snapshot: PlayingSnapshot }) {
  const { mode, stage, item, miss, target } = snapshot

  if (mode === 'fix' && miss) {
    return (
      <p className="message is-miss" aria-live="polite">
        {miss.outcome === 'confusion' && miss.other && (
          <>
            <b>{miss.other.answers[0]}</b> is <PromptView item={miss.other} slot="inline" />.{' '}
          </>
        )}
        {miss.outcome === 'near' && 'So close. '}
        {item.explain ?? `The answer is ${target}.`}
      </p>
    )
  }

  return (
    <p className="message" aria-live="polite">
      {stage !== 'recall' ? item.clue : null}
    </p>
  )
}
