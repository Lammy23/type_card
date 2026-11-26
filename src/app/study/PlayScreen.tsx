import { Input } from '../../lammy-kit/ui/input.tsx'
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import type { Recorder } from '../../core/study/progress.ts'
import { runTime } from '../../core/study/runs.ts'
import { Session, type PastCard, type PlayingSnapshot, type SavedSession, type SessionPlan, type Snapshot } from '../../core/study/session.ts'
import type { Deck, Item, Outcome, Stage, StudyMode } from '../../core/sets/types.ts'
import { AnswerLine } from './AnswerLine.tsx'
import { Carousel } from './Carousel.tsx'
import { isPicture, sharedScale, twinsOf } from './slides.ts'
import { PromptView } from './PromptView.tsx'
import { canCompact, setCompact, useCompact } from '../shell/compact.ts'
import { play, setMuted, useMuted } from './sound.ts'
import { Window, WindowBar, Wordmark } from '../../lammy-kit/WindowBar.tsx'
import { isDesktop } from '../../vault/index.ts'
import { Summary, type SummaryActions } from './Summary.tsx'
import { rendererFor } from '../../renderers/index.ts'
import { formatClock, formatPercent, formatSpeed } from '../sets/format.ts'
import { getSettings, imageScale, modelScale, shortcuts, spellingRules, textScale } from '../../settings.ts'
import { describe, pressed, QUIT_CHORD } from '../../shortcuts.ts'
import { EditScreen } from '../sets/EditScreen.tsx'
import { Keyboard } from '../settings/Keyboard.tsx'
import { nextKey } from '../settings/keyboard-layout.ts'
import type { ItemEditor } from './study.ts'
import { Button } from '../../lammy-kit/ui/button.tsx'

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
  /**
   * Leave for good: whatever was kept to resume is dropped. Given for a
   * lesson, which is the one kind of session Escape keeps. Without it,
   * quitting is the same as leaving.
   */
  onQuit?: () => void
  /** Opens questions for editing. Without it the edit shortcut does nothing. */
  editor?: ItemEditor
  /** What the summary offers next. Called once the session is over. */
  actions: () => SummaryActions
  onExit: () => void
}

const STAGE_NAME: Record<Stage, string> = { copy: 'Copy', cue: 'Cue', recall: 'Recall' }
const SINGLE_ROUND_NAME: Record<StudyMode, string> = { lesson: 'Recall', review: 'Review', pretest: 'Pre-test', speedrun: 'Speedrun' }

/** One sitting, played on the keyboard alone. */
export function PlayScreen(props: Props) {
  const { plan, title, recorder, today, bestMs = null, restore = null, onPause, onQuit, editor, actions, onExit } = props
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
  // Looking back at a card already done: its key, or null while on the card being asked.
  const [viewKey, setViewKey] = useState<number | null>(null)
  const [editing, setEditing] = useState<{ deck: Deck; item: Item } | null>(null)
  // Looking back stops at the start of the round being played (see Session.history).
  const history = snapshot.status === 'playing' ? session.history() : []
  const viewIndex = viewKey === null ? -1 : history.findIndex((past) => past.key === viewKey)
  const viewed: PastCard | null = viewIndex >= 0 ? history[viewIndex] : null
  // A picture's "Not this one" lookalikes, set beside it at the same size. Once
  // chosen it holds for the rest of the sitting, so a set of near twins, such as
  // dog breeds, does not have to be asked for card after card.
  const [comparing, setComparing] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const shown = viewed?.item ?? (snapshot.status === 'playing' ? snapshot.item : null)
  const canCompare = shown !== null && twinsOf(shown) > 0
  const canExpand = snapshot.status === 'playing' && snapshot.mode === 'fix' && !viewed && (isPicture(snapshot.item.prompt) || (snapshot.miss?.other != null && isPicture(snapshot.miss.other.prompt)))
  useEffect(() => { setExpanded(false) }, [snapshot.status === 'playing' ? snapshot.item : null, snapshot.status === 'playing' ? snapshot.mode : null])
  const [pictures] = useState(() =>
    plan.segments.some((segment) => segment.cards.some((card) => isPicture(card.item.prompt))),
  )
  const [models] = useState(() =>
    plan.segments.some((segment) => segment.cards.some((card) => card.item.prompt.type === 'model3d')),
  )
  // A review that mixes words, pictures and models draws them all at one size.
  const [scale] = useState(() =>
    sharedScale(
      plan.kind,
      plan.segments.flatMap((segment) => segment.cards.map((card) => card.item.prompt)),
      { card: textScale(), image: imageScale(), model: modelScale() },
    ),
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
    // The edit page has the keyboard while it is open, and so does a panel over the session: the list of keys.
    if (editing || document.querySelector('[data-modal-content]')) return
    const keys = shortcuts()
    if (editor && pressed(event, keys.edit)) {
      event.preventDefault()
      event.stopPropagation()
      if (viewed) setEditing({ deck: viewed.deck, item: viewed.item })
      else if (snapshot.status === 'playing') setEditing({ deck: snapshot.deck, item: snapshot.item })
      return
    }
    if (snapshot.status === 'playing') {
      // Looking back is read-only, and never goes past the card being asked.
      const step = (key: number | null) => {
        event.preventDefault()
        event.stopPropagation()
        setViewKey(key)
      }
      if (pressed(event, keys.back)) {
        if (history.length === 0) return step(null)
        return step(viewIndex < 0 ? history[history.length - 1].key : history[Math.max(0, viewIndex - 1)].key)
      }
      if (pressed(event, keys.forward)) {
        return step(viewIndex < 0 || viewIndex >= history.length - 1 ? null : history[viewIndex + 1].key)
      }
      if (pressed(event, keys.current)) return step(null)
      if (pressed(event, keys.compare)) {
        event.preventDefault()
        event.stopPropagation()
        if (canExpand) setExpanded((on) => !on)
        else if (canCompare) setComparing((on) => !on)
        return
      }
      if (viewed) {
        // Enter on a card looked back at returns to the question. It never answers it.
        if (event.key === 'Enter') return step(null)
        // Typing returns too, and the key goes on to the answer line.
        if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) setViewKey(null)
      }
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onExit()
      return
    }
    if (pressed(event, QUIT_CHORD)) {
      event.preventDefault()
      event.stopPropagation()
      // Once the session is over there is nothing left to drop.
      if (snapshot.status === 'playing' && onQuit) onQuit()
      else onExit()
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

  const canTurn = snapshot.status === 'playing' && !viewed && rendererFor(snapshot.item.prompt.type).turn !== undefined

  if (editing && editor) {
    const state = editor.state(editing.deck, editing.item)
    return (
      <Window desktop={isDesktop} bar={<Wordmark name="Type Card" />}>
        <EditScreen
          deck={editing.deck}
          item={editing.item}
          original={state.original}
          edit={state.edit}
          turnedOff={state.turnedOff}
          onSave={(edit, turnedOff) => {
            editor.save(editing.deck, editing.item, edit, turnedOff)
            // The card being asked takes up the new answers at once.
            session.refresh()
          }}
          onClose={() => setEditing(null)}
        />
      </Window>
    )
  }
  const keys = shortcuts()

  // A review mixes sets, so say which one the current card is from.
  const heading = snapshot.status === 'playing' && plan.kind === 'review' ? `${title} · ${snapshot.deck.name}` : title

  return (
    <div className="window">
      {/* One thin bar, which is the window's own: the way out, what is being played, how far along it is, and how it is going. */}
      <WindowBar desktop={isDesktop} className="playbar">
        <Button variant="quiet" tabIndex={-1} onClick={onExit}>
          Esc
        </Button>
        {/* Escape keeps a lesson to resume. This drops it, so the next one starts afresh. */}
        {onQuit && snapshot.status === 'playing' && (
          <Button variant="quiet" tabIndex={-1} title={`Leave and drop this lesson (${QUIT_CHORD})`} onClick={onQuit}>
            Quit
          </Button>
        )}
        <h1 className="playbar-title">{heading}</h1>
        <ol className="rounds" aria-label="Progress">
          {snapshot.rounds.map((round, index) => {
            const active = snapshot.status === 'playing' && snapshot.round === index
            const state = active ? 'active' : round.done >= round.total ? 'done' : 'todo'
            const name = snapshot.rounds.length === 1 ? SINGLE_ROUND_NAME[plan.kind] : STAGE_NAME[round.stage]
            return (
              <li key={index} data-state={state} aria-current={active ? 'step' : undefined}>
                <span className="round-name">{name}</span>
                <span className="round-count">
                  {active ? round.done + 1 : round.done} / {round.total}
                </span>
                <span className="round-bar">
                  <span style={{ transform: `scaleX(${round.done / round.total})` }} />
                </span>
              </li>
            )
          })}
        </ol>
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
      </WindowBar>

      <main className="screen play">
        {snapshot.status === 'playing' ? (
          <form
            className="pad"
            ref={padRef}
            data-turns={canTurn || undefined}
            autoComplete="off"
            onPointerDown={(event) => {
              if (canTurn && !canExpand && event.button === 0) event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={(event) => {
              // A prompt with depth turns under the pointer while the button is down.
              if (!canTurn || !event.currentTarget.hasPointerCapture(event.pointerId)) return
              const prompt = padRef.current?.querySelector<HTMLElement>(".slide[data-slot='current'] .prompt")
              if (prompt) rendererFor(snapshot.item.prompt.type).turn?.(prompt, event.movementX, event.movementY)
            }}
            data-looking-back={viewed ? true : undefined}
            data-keyboard={(getSettings().keyboard && !compact) || undefined}
            onClick={(event) => {
              // The lookalikes beside a picture are drawn by its renderer, as a button that says so.
              if (event.target instanceof Element && event.target.closest("[data-action='compare']")) setComparing((on) => !on)
              else if (canExpand && event.target instanceof Element && event.target.closest(".slide[data-slot='current'] .prompt")) setExpanded((on) => !on)
            }}
            onSubmit={(event) => {
              event.preventDefault()
              if (viewed) setViewKey(null)
              else session.enter()
            }}
          >
            <Carousel
              cards={(viewed && session.cardsAround(viewed.key)) || snapshot.cards}
              pictures={pictures}
              models={models}
              comparing={comparing}
              scale={scale}
              expanded={canExpand && expanded}
            />
            {viewed ? (
              <PastLine past={viewed} />
            ) : (
              <>
                <AnswerLine snapshot={snapshot} />
                <Message snapshot={snapshot} expanded={expanded} onExpand={() => setExpanded((on) => !on)} />
              </>
            )}
            {getSettings().keyboard && !compact && (
              <Keyboard
                next={
                  viewed
                    ? null
                    : nextKey({
                        mode: snapshot.mode,
                        target: snapshot.target,
                        buffer: snapshot.buffer,
                        folding: snapshot.deck.fold,
                        autoCheck: getSettings().autoCheck,
                      })
                }
                rejections={snapshot.rejections}
              />
            )}
            <Input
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
              onChange={(event) => {
                setViewKey(null)
                session.setText(event.target.value)
              }}
              onKeyDown={(event) => {
                // The caret always sits at the end of the line.
                if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
                  event.preventDefault()
                }
              }}
            />
            <p className="pad-hint">
              {viewed ? (
                <>
                  Looking back, {history.length - viewIndex} {history.length - viewIndex === 1 ? 'card' : 'cards'} before the
                  question · <kbd>{describe(keys.back)}</kbd> <kbd>{describe(keys.forward)}</kbd> to move ·{' '}
                  <kbd>{describe(keys.current)}</kbd> or type to return
                  {editor && (
                    <>
                      {' '}
                      · <kbd>{describe(keys.edit)}</kbd> to edit
                    </>
                  )}
                </>
              ) : (
                <>
                  {hintFor(snapshot)}
                  {canTurn && ' · drag to turn'}
                  {canExpand && <> · <kbd>{describe(keys.compare)}</kbd> {expanded ? 'make picture smaller' : 'enlarge picture'}</>}
                  {canCompare && !canExpand && (
                    <>
                      {' '}
                      · <kbd>{describe(keys.compare)}</kbd> {comparing ? 'make small again' : 'compare side by side'}
                    </>
                  )}
                  {history.length > 0 && (
                    <>
                      {' '}
                      · <kbd>{describe(keys.back)}</kbd> look back
                    </>
                  )}
                </>
              )}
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
    </div>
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

const OUTCOME_NAME: Record<Outcome, string> = {
  clean: 'right',
  near: 'a near miss',
  wrong: 'wrong',
  blank: 'not known',
  confusion: 'mixed up',
}

/** A card looked back at: its answer, and how it went. Nothing here can be changed. */
function PastLine({ past }: { past: PastCard }) {
  const stage = STAGE_NAME[past.stage]
  let how: string
  if (past.outcome === null) how = `${stage}: done before the lesson was left.`
  else if (past.stage === 'copy') how = `${stage}: copied.`
  else if (past.outcome === 'clean') how = `${stage}: right first time.`
  else how = `${stage}: ${OUTCOME_NAME[past.outcome]}${past.typed ? `, you typed "${past.typed}"` : ''}. Then retyped.`
  return (
    <>
      <div className="answer" data-mode="past">
        <span className="typed">{past.item.answers[0]}</span>
      </div>
      <p className="message" aria-live="polite">
        {how}
        {past.rating && ` Graded ${past.rating[0].toUpperCase()}${past.rating.slice(1)}.`}
        {past.item.explain && (
          <>
            <br />
            {past.item.explain}
          </>
        )}
      </p>
    </>
  )
}

/** The line under the answer: a clue while studying, the explanation after a miss. */
function Message({ snapshot, expanded, onExpand }: { snapshot: PlayingSnapshot; expanded: boolean; onExpand: () => void }) {
  const { mode, stage, deck, item, miss, target } = snapshot

  if (mode === 'fix' && miss) {
    return (
      <p className="message is-miss" aria-live="polite">
        {miss.outcome === 'confusion' && miss.other && (
          <>
            <b>{miss.other.answers[0]}</b> is {isPicture(miss.other.prompt) ? (
              <Button variant="chrome" type="button" className="correction-picture" data-expanded={expanded || undefined} tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={onExpand} aria-label={expanded ? 'Make correction smaller' : 'Enlarge correction'}>
                <PromptView deck={deck} item={miss.other} slot="inline" />
              </Button>
            ) : <PromptView deck={deck} item={miss.other} slot="inline" />}.{' '}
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
