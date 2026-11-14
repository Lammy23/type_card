import { useEffect, useRef, useState } from 'react'
import { dayOf } from '../core/day.ts'
import type { SessionPlan } from '../core/session.ts'
import { bestRun, runsOf } from '../core/runs.ts'
import { lessonPlan, newItemsLeft, pretestPlan, reviewPlan, speedrunPlan, statusOf } from '../core/today.ts'
import type { Deck } from '../core/types.ts'
import { openBrowserVault } from '../vault/browser.ts'
import { isDesktop, rememberedVault, rememberVault } from '../vault/index.ts'
import { addExamples, declineExamples, openVault } from '../vault/tauri.ts'
import { restoreCompact } from './compact.ts'
import { GridScreen } from './GridScreen.tsx'
import { useArrowNav } from './keys.ts'
import { HomeScreen } from './HomeScreen.tsx'
import { PlayScreen } from './PlayScreen.tsx'
import { SettingsScreen } from './SettingsScreen.tsx'
import { openStudy, type Study } from './study.ts'
import type { SummaryActions } from './Summary.tsx'
import { VaultScreen } from './VaultScreen.tsx'

type Boot =
  | { status: 'loading' }
  /** No vault is open. `error` says why the last one could not be opened. */
  | { status: 'choose'; error: string | null }
  | { status: 'ready'; study: Study }

type Route =
  | { name: 'home' }
  /** `run` changes on every start, so each session gets a fresh screen. */
  | { name: 'play'; run: number; plan: SessionPlan; title: string; deckId: string | null; bestMs: number | null }
  | { name: 'grid'; deckId: string }
  | { name: 'settings' }

export function App() {
  const [boot, setBoot] = useState<Boot>({ status: 'loading' })
  const [route, setRoute] = useState<Route>({ name: 'home' })
  const [selected, setSelected] = useState(0)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [offerClosed, setOfferClosed] = useState(false)
  useArrowNav()

  const open = async (load: () => Promise<Study>, describe: string) => {
    setBoot({ status: 'loading' })
    try {
      const study = await load()
      rememberVault(study.vault.path)
      setSaveError(null)
      setOfferClosed(false)
      setRoute({ name: 'home' })
      setSelected(0)
      setBoot({ status: 'ready', study })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      setBoot({ status: 'choose', error: `${describe}: ${reason}` })
    }
  }
  const openPath = (path: string) => open(async () => openStudy(await openVault(path), setSaveError), 'That vault could not be opened')

  // Open the last vault once, at startup. The ref keeps React's development
  // double-run of effects from opening it twice.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void restoreCompact().catch(() => {})
    if (!isDesktop) {
      void open(async () => openStudy(await openBrowserVault(), setSaveError), 'Could not load the example sets')
      return
    }
    const last = rememberedVault()
    if (last) void openPath(last)
    else setBoot({ status: 'choose', error: null })
  }, [])

  if (boot.status === 'loading') {
    return (
      <main className="screen splash">
        <p className="note">Opening…</p>
      </main>
    )
  }
  if (boot.status === 'choose') {
    return <VaultScreen error={boot.error} onOpen={openPath} />
  }

  const { study } = boot
  const { vault, progress } = study
  const memory = progress.memory
  const today = dayOf(Date.now())
  const home = () => setRoute({ name: 'home' })
  const offered = vault.path !== null && !offerClosed ? (vault.newExamples ?? []) : []
  const bestOf = (deck: Deck) => bestRun(runsOf(study.log, deck))?.timeMs ?? null
  const play = (plan: SessionPlan, title: string, deck: Deck | null) => {
    if (plan.segments.every((segment) => segment.cards.length === 0)) return
    setRoute((current) => ({
      name: 'play',
      run: current.name === 'play' ? current.run + 1 : 1,
      plan,
      title,
      deckId: deck?.id ?? null,
      // The time to beat is the best as it stood when the run began.
      bestMs: deck && plan.kind === 'speedrun' ? bestOf(deck) : null,
    }))
  }
  const review = () => play(reviewPlan(vault.decks, memory, dayOf(Date.now())), 'Review', null)
  const learn = (deck: Deck) => play(lessonPlan(deck, memory, dayOf(Date.now())), `${deck.name} · Lesson`, deck)
  const pretest = (deck: Deck) => play(pretestPlan(deck, memory, dayOf(Date.now())), `${deck.name} · Pre-test`, deck)
  const speedrun = (deck: Deck) => play(speedrunPlan(deck), `${deck.name} · Speedrun`, deck)

  if (route.name === 'play') {
    const deck = vault.decks.find((candidate) => candidate.id === route.deckId) ?? null
    // What the summary offers next. Worked out when asked, so it sees the progress the session made.
    const actions = (): SummaryActions => {
      const day = dayOf(Date.now())
      if (route.plan.kind === 'speedrun' && deck) {
        return { primary: { label: 'Home', run: home }, secondary: { label: 'Run again', run: () => speedrun(deck) } }
      }
      if (route.plan.kind !== 'lesson' || !deck) return { primary: { label: 'Home', run: home } }
      const hasMore = statusOf(deck, memory, day).fresh.length > 0
      if (!hasMore) return { primary: { label: 'Home', run: home } }
      // Past the day's limit the next lesson is still there, but no longer the default.
      return newItemsLeft(memory, day) > 0
        ? { primary: { label: 'Next lesson', run: () => learn(deck) } }
        : { primary: { label: 'Home', run: home }, secondary: { label: 'One more lesson', run: () => learn(deck) } }
    }
    return (
      <PlayScreen
        key={route.run}
        plan={route.plan}
        title={route.title}
        recorder={progress}
        today={today}
        bestMs={route.bestMs}
        actions={actions}
        onExit={home}
      />
    )
  }

  if (route.name === 'settings') return <SettingsScreen decks={vault.decks} onExit={home} />

  if (route.name === 'grid') {
    const deck = vault.decks.find((candidate) => candidate.id === route.deckId)
    if (deck) return <GridScreen deck={deck} memory={memory} attempts={study.log} today={today} onExit={home} />
  }

  return (
    <HomeScreen
      vault={vault}
      memory={memory}
      today={today}
      selected={Math.min(selected, Math.max(0, vault.decks.length - 1))}
      saveError={saveError}
      newExamples={offered.map((example) => example.name)}
      onAddExamples={async () => {
        const path = vault.path
        if (path === null) return
        await addExamples(path, offered).then(
          async () => {
            await vault.store.close().catch(() => {})
            await openPath(path)
          },
          (error: unknown) => setSaveError(error instanceof Error ? error.message : String(error)),
        )
      }}
      onDeclineExamples={() => {
        if (vault.path !== null) declineExamples(vault.path, offered)
        setOfferClosed(true)
      }}
      onSelect={setSelected}
      onReview={review}
      onLearn={learn}
      onPretest={pretest}
      onSpeedrun={speedrun}
      onSettings={() => setRoute({ name: 'settings' })}
      bests={new Map(vault.decks.flatMap((deck) => (bestOf(deck) === null ? [] : [[deck.id, bestOf(deck) ?? 0] as const])))}
      onGrid={(deck) => setRoute({ name: 'grid', deckId: deck.id })}
      onSwitchVault={
        isDesktop
          ? () => {
              void vault.store.close().catch(() => {})
              setBoot({ status: 'choose', error: null })
            }
          : null
      }
    />
  )
}
