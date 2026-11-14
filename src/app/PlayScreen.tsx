import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import type { Recorder } from '../core/progress.ts'
import { runTime } from '../core/runs.ts'
import { Session, type PlayingSnapshot, type SavedSession, type SessionPlan, type Snapshot } from '../core/session.ts'
import type { Stage, StudyMode } from '../core/types.ts'
import { AnswerLine } from './AnswerLine.tsx'
import { Carousel, isPicture } from './Carousel.tsx'
import { PromptView } from './PromptView.tsx'
import { canCompact, setCompact, useCompact } from './compact.ts'
import { play, setMuted, useMuted } from './sound.ts'
import { Summary, type SummaryActions } from './Summary.tsx'
import { rendererFor } from '../renderers/index.ts'
import { formatClock, formatPercent, formatSpeed } from './format.ts'
import { getSettings, spellingRules } from '../settings.ts'

interface Props {
  plan: SessionPlan
  title: string
  /** Judges and saves each attempt. */
  recorder: Recorder
  /** The study day, for wording due dates in the summary. */
  today: number
  /** For a speedrun: the set's best time before this run, or null if it has none. */
  bestMs?: number | null
  /** An unfinished lesson to take up again, exactly where it stopped. */
  restore?: SavedSession | null
  /**
   * Told where the session stands each time it moves to another card, and
   * null once it is over, so an unfinished lesson can be taken up later.
   */
  onPause?: (saved: SavedSession | null) => void
  /** What the summary offers next. Called once the session is over. */
  actions: () => SummaryActions
  onExit: () => void
}

const STAGE_NAME: Record<Stage, string> = { copy: 'Copy', cue: 'Cue', recall: 'Recall' }
const SINGLE_ROUND_NAME: Record<StudyMode, string> = { lesson: 'Recall', review: 'Review', pretest: 'Pre-test', speedrun: 'Speedrun' }

/** One sitting, played on the keyboard alone. */
export function PlayScreen({ plan, title, recorder, today, bestMs = null, restore = null, onPause, actions, onExit }: Props) {
  const [session] = useState(
    () =>
      new Session(plan, {
        recorder,
        autoCheck: getSettings().autoCheck,
        spelling: spellingRules(),
        restore: restore ?? undefined,
      }),
  )
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const inputRef = useRef<HTMLInputElement>(null)
  const padRef = useRef<HTMLFormElement>(null)
  const done = snapshot.status === 'done'
  const [pictures] = useState(() =>
    plan.segments.some((segment) => segment.cards.some((card) => isPicture(card.item.prompt))),
  )

  // In development the session is reachable from the console, so a sitting
  // can be driven by a script. Nothing in the app reads this.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const debug = window as { __typecardSession?: Session }
    debug.__typecardSession = session
    return () => {
      delete debug.__typecardSession
    }
  }, [session])
  const next = done ? actions() : null

  // Keep the lesson's place each time it moves on, and when a miss is being
  // retyped, so leaving at any point loses nothing. Typing within a card is
  // not kept: the card starts clean when it is taken up again.
  const place =
    snapshot.status === 'done'
      ? 'done'
      : `${snapshot.cards.find((card) => card.slot === 'current')?.key}:${snapshot.mode}`
  const pause = useEffectEvent(() => onPause?.(session.save()))
  useEffect(() => {
    pause()
  }, [place])

  // The sounds follow what the session reports, so they cannot disagree with
  // it: a key that changed the line, a key that was blocked, a card done, a miss.
  const muted = useMuted()
  const compact = useCompact()
  // Starts from where the session stands, so a lesson taken up again does not
  // greet you with the sound of the cards it had already done.
  const heard = useRef({
    length: 0,
    rejections: 0,
    cards: snapshot.stats.cards,
    hits: snapshot.stats.hits,
    misses: snapshot.stats.misses,
    fixing: snapshot.status === 'playing' && snapshot.mode === 'fix',
  })
  // Clean Cue and Recall answers in a row. Copy does not count: the answer is on screen.
  const streak = useRef(0)
  useEffect(() => {
    const before = heard.current
    const playing = snapshot.status === 'playing'
    const now = {
      length: playing ? snapshot.buffer.length : 0,
      rejections: playing ? snapshot.rejections : before.rejections,
      cards: snapshot.stats.cards,
      hits: snapshot.stats.hits,
      misses: snapshot.stats.misses,
      fixing: playing && snapshot.mode === 'fix',
    }
    heard.current = now
    if (now.misses > before.misses) {
      streak.current = 0
      play('miss')
    } else if (now.hits > before.hits) {
      streak.current++
      play('hit', streak.current)
    }
    // A card that leaves after its answer was retyped has had its sound already.
    else if (now.cards > before.cards) play(before.fixing ? 'key' : 'hit')
    else if (now.rejections > before.rejections) play('blocked')
    else if (now.length !== before.length) play('key')
  }, [snapshot])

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
      event.stopPropagation()
      onExit()
      return
    }
    // Letters are for answers, so the mute is on a key that types nothing.
    if (event.key === 'F2') {
      event.preventDefault()
      setMuted(!muted)
      return
    }
    if (event.key === 'F3' && canCompact) {
      event.preventDefault()
      void setCompact(!compact)
      return
    }
    if (!next) {
      // Whatever has focus, typing goes to the answer line.
      if (document.activeElement !== inputRef.current) inputRef.current?.focus()
      return
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.target instanceof HTMLButtonElement) return
    // The key is used up here. Without this the screen that opens next would
    // see the same Enter and act on it too.
    if (event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      next.primary.run()
    } else if (event.key.toLowerCase() === 'n' && next.secondary) {
      event.preventDefault()
      event.stopPropagation()
      next.secondary.run()
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener, true)
    return () => window.removeEventListener('keydown', listener, true)
  }, [])

  const canTurn = snapshot.status === 'playing' && rendererFor(snapshot.item.prompt.type).turn !== undefined

  // A review mixes sets, so say which one the current card is from.
  const heading = snapshot.status === 'playing' && plan.kind === 'review' ? `${title} · ${snapshot.deck.name}` : title

  return (
    <main className="screen play">
      <header className="play-head">
        <button type="button" className="btn" tabIndex={-1} onClick={onExit}>
          <kbd>Esc</kbd> Home
        </button>
        <h1 className="play-title">{heading}</h1>
        <button type="button" className="btn btn-quiet" tabIndex={-1} aria-pressed={!muted} onClick={() => setMuted(!muted)}>
          Sound {muted ? 'off' : 'on'} <kbd>F2</kbd>
        </button>
        <dl className="stats">
          {plan.kind === 'speedrun' ? (
            <div>
              <dt>Time</dt>
              <dd>
                <RunClock session={session} snapshot={snapshot} />
              </dd>
            </div>
          ) : (
            <div>
              <dt>Speed</dt>
              <dd>{formatSpeed(snapshot.stats.perMinute)}</dd>
            </div>
          )}
          <div>
            <dt>Accuracy</dt>
            <dd>{formatPercent(snapshot.stats.accuracy)}</dd>
          </div>
        </dl>
      </header>

      <ol className="rounds" aria-label="Progress" style={{ gridTemplateColumns: `repeat(${snapshot.rounds.length}, minmax(0, 1fr))` }}>
        {snapshot.rounds.map((round, index) => {
          const active = snapshot.status === 'playing' && snapshot.round === index
          const state = active ? 'active' : round.done >= round.total ? 'done' : 'todo'
          const name = snapshot.rounds.length === 1 ? SINGLE_ROUND_NAME[plan.kind] : STAGE_NAME[round.stage]
          return (
            <li key={index} data-state={state} aria-current={active ? 'step' : undefined}>
              <span className="round-name">
                {snapshot.rounds.length > 1 && <span className="round-number">{index + 1}</span>} {name}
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
          ref={padRef}
          data-turns={canTurn || undefined}
          autoComplete="off"
          onPointerDown={(event) => {
            if (canTurn && event.button === 0) event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            // A prompt with depth turns under the pointer while the button is down.
            if (!canTurn || !event.currentTarget.hasPointerCapture(event.pointerId)) return
            const prompt = padRef.current?.querySelector<HTMLElement>(".slide[data-slot='current'] .prompt")
            if (prompt) rendererFor(snapshot.item.prompt.type).turn?.(prompt, event.movementX, event.movementY)
          }}
          onSubmit={(event) => {
            event.preventDefault()
            session.enter()
          }}
        >
          <Carousel cards={snapshot.cards} pictures={pictures} />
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
          <p className="pad-hint">
            {hintFor(snapshot)}
            {canTurn && ' · drag to turn'}
          </p>
        </form>
      ) : (
        next && (
          <Summary
            snapshot={snapshot}
            title={title}
            today={today}
            run={plan.kind === 'speedrun' ? { ...clockOf(session), best: bestMs } : undefined}
            actions={next}
            onExit={onExit}
          />
        )
      )}
    </main>
  )
}

/** A speedrun's clock so far: the cards answered, and a penalty for each miss. */
function clockOf(session: Session): { timeMs: number; misses: number } {
  const misses = session.attempts.filter((attempt) => attempt.outcome !== 'clean').length
  const cardMs = session.attempts.reduce((sum, attempt) => sum + attempt.totalMs, 0)
  return { timeMs: runTime(cardMs, misses), misses }
}

/**
 * The running clock of a speedrun. It counts while a card waits for its
 * answer and stands still while a missed answer is retyped, where the
 * penalty has already been added.
 */
function RunClock({ session, snapshot }: { session: Session; snapshot: Snapshot }) {
  const [, redraw] = useState(0)
  const running = snapshot.status === 'playing' && snapshot.mode !== 'fix'
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => redraw((count) => count + 1), 100)
    return () => window.clearInterval(timer)
  }, [running])
  const onCard = snapshot.status === 'playing' && running ? Math.max(0, Date.now() - snapshot.shownAt) : 0
  return <>{formatClock(clockOf(session).timeMs + onCard)}</>
}

function hintFor(snapshot: PlayingSnapshot): string {
  // With auto-check off, a copied answer typed out in full waits for Enter.
  if (snapshot.mode !== 'free' && snapshot.buffer === snapshot.target) return 'Enter to carry on'
  if (snapshot.mode === 'fix') return 'Type the answer to carry on'
  if (snapshot.mode === 'copy') return 'Type the answer shown'
  return 'Enter to check, or when you do not know'
}

/** The line under the answer: a clue while studying, the explanation after a miss. */
function Message({ snapshot }: { snapshot: PlayingSnapshot }) {
  const { mode, stage, deck, item, miss, target } = snapshot

  if (mode === 'fix' && miss) {
    return (
      <p className="message is-miss" aria-live="polite">
        {miss.outcome === 'confusion' && miss.other && (
          <>
            <b>{miss.other.answers[0]}</b> is <PromptView deck={deck} item={miss.other} slot="inline" />.{' '}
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
