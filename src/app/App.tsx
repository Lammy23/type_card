import { useEffect, useRef, useState } from 'react'
import { dayOf } from '../core/day.ts'
import { restorePlan, type SavedSession, type SessionPlan } from '../core/session.ts'
import { bestRun, runsOf } from '../core/runs.ts'
import { lessonPlan, newItemsLeft, pretestPlan, reviewPlan, speedrunPlan, statusOf } from '../core/today.ts'
import type { Deck } from '../core/types.ts'
import type { Store } from '../storage/store.ts'
import { openBrowserVault, removeBrowserDeck, restoreBrowserDecks } from '../vault/browser.ts'
import { isDesktop, rememberedVault, rememberVault } from '../vault/index.ts'
import {
  addAgentKit,
  addExamples,
  agentKitDeclined,
  declineAgentKit,
  declineExamples,
  exampleFolders,
  keepExamples,
  onVaultChanged,
  openVault,
  removeDeck,
  updateExamples,
} from '../vault/tauri.ts'
import { CheckScreen } from './CheckScreen.tsx'
import { restoreCompact } from './compact.ts'
import { GridScreen } from './GridScreen.tsx'
import { useHoldRepeat } from './hold.ts'
import { useArrowNav } from './keys.ts'
import { HomeScreen } from './HomeScreen.tsx'
import { PlayScreen } from './PlayScreen.tsx'
import { SettingsScreen } from './SettingsScreen.tsx'
import {
  approveDeck,
  changeOptions,
  checkingFor,
  defaultLessonSize,
  defaultNewOrder,
  itemState,
  keepPaused,
  openStudy,
  originalOf,
  saveItem,
  type ItemEditor,
  type Study,
} from './study.ts'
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
  | {
      name: 'play'
      run: number
      plan: SessionPlan
      title: string
      deckId: string | null
      bestMs: number | null
      /** An unfinished lesson being taken up again, exactly where it stopped. */
      restore: SavedSession | null
    }
  | { name: 'grid'; deckId: string }
  /** A set laid out to be read through and approved before it is taught. */
  | { name: 'check'; deckId: string }
  | { name: 'settings' }

export function App() {
  const [boot, setBoot] = useState<Boot>({ status: 'loading' })
  const [route, setRoute] = useState<Route>({ name: 'home' })
  const [selected, setSelected] = useState(0)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [offerClosed, setOfferClosed] = useState(false)
  const [staleClosed, setStaleClosed] = useState(false)
  const [kitClosed, setKitClosed] = useState(false)
  useArrowNav()
  useHoldRepeat()

  /** `keep` leaves the screen and the chosen set as they are: the same vault is being read again. */
  const open = async (load: () => Promise<Study>, describe: string, keep = false) => {
    if (!keep) setBoot({ status: 'loading' })
    try {
      const study = await load()
      rememberVault(study.vault.path)
      setSaveError(null)
      if (!keep) {
        setOfferClosed(false)
        setStaleClosed(false)
        setKitClosed(false)
        setRoute({ name: 'home' })
        setSelected(0)
      }
      setBoot({ status: 'ready', study })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      setBoot({ status: 'choose', error: `${describe}: ${reason}` })
    }
  }
  /** `reuse` is the store of this same vault, already open: its sets are read again and its progress is left alone. */
  const openPath = (path: string, keep = false, reuse?: Store) =>
    open(async () => openStudy(await openVault(path, reuse), setSaveError), 'That vault could not be opened', keep)
  const openPreview = (keep = false) =>
    open(async () => openStudy(await openBrowserVault(), setSaveError), 'Could not load the example sets', keep)

  // Open the last vault once, at startup. The ref keeps React's development
  // double-run of effects from opening it twice.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void restoreCompact().catch(() => {})
    if (!isDesktop) {
      void openPreview()
      return
    }
    const last = rememberedVault()
    if (last) void openPath(last)
    else setBoot({ status: 'choose', error: null })
  }, [])

  // The vault's files can change under the app: an agent writes a set, or one
  // is edited by hand. The shell says when, and the sets are read again. A
  // session in play is never pulled out from under the person. The change
  // waits until they are back on another screen.
  const changed = useRef(false)
  const rereading = useRef(false)
  const catchUp = useRef<() => void>(() => {})
  useEffect(() => {
    if (!isDesktop) return
    let stop = () => {}
    let over = false
    void onVaultChanged(() => {
      changed.current = true
      catchUp.current()
    }).then((unlisten) => {
      if (over) unlisten()
      else stop = unlisten
    })
    return () => {
      over = true
      stop()
    }
  }, [])
  useEffect(() => {
    catchUp.current()
  }, [route.name])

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
  const offered = !offerClosed ? (vault.newExamples ?? []).filter((example) => example.fresh) : []
  const stale = !staleClosed ? (vault.staleExamples ?? []) : []

  /** Read the vault again after its files changed, staying where we are. Its progress stays open. */
  const reread = async () => {
    if (vault.path === null) {
      await vault.store.close().catch(() => {})
      await openPreview(true)
    } else await openPath(vault.path, true, vault.store)
  }
  catchUp.current = () => {
    if (!changed.current || rereading.current || route.name === 'play' || vault.path === null) return
    changed.current = false
    rereading.current = true
    void reread().finally(() => {
      rereading.current = false
      // Files that changed while this was reading are picked up by one more pass.
      catchUp.current()
    })
  }
  /** The sets with something waiting to be looked over. Nothing new from them is taught until it has been. */
  const checking = new Map(
    vault.decks.map((deck) => [deck.id, checkingFor(study, deck)] as const).filter(([, state]) => state.state !== 'approved'),
  )
  const offerKit = vault.agentKit === 'absent' && vault.path !== null && !kitClosed && !agentKitDeclined(vault.path)
  const addKit = async () => {
    if (vault.path === null) return
    await addAgentKit(vault.path)
    await reread()
  }
  /** Add example sets the vault does not have. In the preview this puts removed ones back. */
  const addSets = async (examples: readonly { folder: string }[]) => {
    if (vault.path === null) restoreBrowserDecks(examples.map((example) => example.folder))
    else await addExamples(vault.path, examples)
    await reread()
  }
  /** Erase every attempt on a set. Its items become new again. */
  const resetDeck = async (deck: Deck) => {
    await vault.store.removeDeck(deck.id)
    keepPaused(study, deck.id, null, setSaveError)
    await open(async () => openStudy(vault, setSaveError), 'Progress could not be read again', true)
  }
  /** Take a set out of the vault. Its folder goes to the Recycle Bin; its progress stays in the log. */
  const removeSet = async (deck: Deck) => {
    const folder = vault.folders[deck.id]
    if (!folder) throw new Error(`could not tell which folder ${deck.name} is in`)
    if (vault.path === null) removeBrowserDeck(folder)
    else await removeDeck(vault.path, folder)
    setRoute({ name: 'home' })
    setSelected((index) => Math.max(0, Math.min(index, vault.decks.length - 2)))
    await reread()
  }
  const editor: ItemEditor = {
    state: (deck, item) => itemState(study, deck, item),
    save: (deck, item, edit, turnedOff) => {
      saveItem(study, deck, item, edit, turnedOff, setSaveError)
      setBoot({ status: 'ready', study: { ...study } })
    },
  }
  const bestOf = (deck: Deck) => bestRun(runsOf(study.log, deck))?.timeMs ?? null
  const play = (plan: SessionPlan, title: string, deck: Deck | null, restore: SavedSession | null = null) => {
    if (plan.segments.every((segment) => segment.cards.length === 0)) return
    setRoute((current) => ({
      name: 'play',
      run: current.name === 'play' ? current.run + 1 : 1,
      plan,
      title,
      deckId: deck?.id ?? null,
      // The time to beat is the best as it stood when the run began.
      bestMs: deck && plan.kind === 'speedrun' ? bestOf(deck) : null,
      restore,
    }))
  }
  /** A set's unfinished lesson, if it can still be taken up. One that cannot is forgotten. */
  const pausedPlan = (deck: Deck): { plan: SessionPlan; saved: SavedSession } | null => {
    const saved = study.paused.get(deck.id)
    if (!saved) return null
    const plan = restorePlan(saved, vault.decks)
    if (plan) return { plan, saved }
    keepPaused(study, deck.id, null, setSaveError)
    return null
  }
  const review = () => play(reviewPlan(vault.decks, memory, dayOf(Date.now())), 'Review', null)
  const learn = (deck: Deck) => {
    // A lesson left part-way is taken up where it stopped, as Anki keeps cards in learning.
    const paused = pausedPlan(deck)
    if (paused) play(paused.plan, `${deck.name} · Lesson`, deck, paused.saved)
    else play(lessonPlan(deck, memory, dayOf(Date.now())), `${deck.name} · Lesson`, deck)
  }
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
        restore={route.restore}
        editor={editor}
        onPause={
          route.plan.kind === 'lesson' && route.deckId !== null
            ? (saved) => keepPaused(study, route.deckId ?? '', saved, setSaveError)
            : undefined
        }
        actions={actions}
        onExit={home}
      />
    )
  }

  if (route.name === 'settings') {
    return (
      <SettingsScreen
        decks={vault.decks}
        agentKit={vault.agentKit && vault.path !== null ? { state: vault.agentKit, onAdd: addKit } : null}
        onExit={home}
      />
    )
  }

  if (route.name === 'check') {
    const deck = vault.decks.find((candidate) => candidate.id === route.deckId)
    const state = deck ? checking.get(deck.id) : undefined
    if (deck && state) {
      return (
        <CheckScreen
          deck={deck}
          checking={state}
          original={originalOf}
          onApprove={() => {
            approveDeck(study, deck, setSaveError)
            setBoot({ status: 'ready', study: { ...study } })
            home()
          }}
          onExit={home}
        />
      )
    }
  }

  if (route.name === 'grid') {
    const deck = vault.decks.find((candidate) => candidate.id === route.deckId)
    if (deck) {
      return (
        <GridScreen
          deck={deck}
          memory={memory}
          attempts={study.log}
          today={today}
          isExample={exampleFolders().includes(vault.folders[deck.id] ?? '')}
          inBrowser={vault.path === null}
          onReset={() => resetDeck(deck)}
          onRemove={() => removeSet(deck)}
          defaultLessonSize={defaultLessonSize(deck)}
          onLessonSize={async (size) => {
            changeOptions(study, deck, { lessonSize: size ?? undefined }, setSaveError)
            setBoot({ status: 'ready', study: { ...study } })
          }}
          defaultNewOrder={defaultNewOrder(deck)}
          onNewOrder={(newOrder) => {
            changeOptions(study, deck, { newOrder }, setSaveError)
            setBoot({ status: 'ready', study: { ...study } })
          }}
          turnedOff={study.options[deck.id]?.turnedOff ?? {}}
          editor={editor}
          onTurnedOff={(turnedOff) => {
            changeOptions(study, deck, { turnedOff }, setSaveError)
            setBoot({ status: 'ready', study: { ...study } })
          }}
          onExit={home}
        />
      )
    }
  }

  return (
    <HomeScreen
      vault={vault}
      memory={memory}
      today={today}
      selected={Math.min(selected, Math.max(0, vault.decks.length - 1))}
      saveError={saveError}
      newExamples={offered.map((example) => example.name)}
      onAddExamples={() => addSets(offered).catch((error: unknown) => setSaveError(message(error)))}
      onDeclineExamples={() => {
        if (vault.path !== null) declineExamples(vault.path, offered)
        setOfferClosed(true)
      }}
      missingExamples={(vault.newExamples ?? []).filter((example) => !offered.includes(example))}
      onAddExample={(example) => addSets([example]).catch((error: unknown) => setSaveError(message(error)))}
      staleExamples={stale.map((example) => example.name)}
      onUpdateExamples={async () => {
        if (vault.path === null) return
        await updateExamples(vault.path, stale).then(reread, (error: unknown) => setSaveError(message(error)))
      }}
      onKeepExamples={async () => {
        if (vault.path !== null) await keepExamples(vault.path, stale)
        setStaleClosed(true)
      }}
      offerKit={offerKit}
      onAddKit={() => addKit().catch((error: unknown) => setSaveError(message(error)))}
      onDeclineKit={() => {
        if (vault.path !== null) declineAgentKit(vault.path)
        setKitClosed(true)
      }}
      checking={checking}
      onCheck={(deck) => setRoute({ name: 'check', deckId: deck.id })}
      onSelect={setSelected}
      onReview={review}
      onLearn={learn}
      paused={new Map(vault.decks.flatMap((deck) => (study.paused.has(deck.id) ? [[deck.id, study.paused.get(deck.id)!] as const] : [])))}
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

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
