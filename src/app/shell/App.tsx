import { useEffect, useRef, useState } from 'react'
import { dayOf } from '../../core/study/day.ts'
import { fieldsOf } from '../../core/sets/edit.ts'
import { stampOf } from '../../core/study/review.ts'
import { judge, openSet, withItemEdit, withList, type SetSource } from '../../core/sets/set-edit.ts'
import { restorePlan, type SavedSession, type SessionPlan } from '../../core/study/session.ts'
import { bestRun, runsOf } from '../../core/study/runs.ts'
import { lessonLength, lessonPlan, newItemsLeft, pretestPlan, reviewPlan, speedrunPlan, statusOf } from '../../core/study/today.ts'
import type { Deck } from '../../core/sets/types.ts'
import type { Store } from '../../storage/store.ts'
import { openBrowserVault, removeBrowserDeck, restoreBrowserDecks } from '../../vault/browser.ts'
import { isDesktop, knownVaults, rememberedVault, rememberVault, vaultName } from '../../vault/index.ts'
import {
  addAgentKit,
  addExamples,
  closeStarterOffer,
  agentKitDeclined,
  declineAgentKit,
  declineExamples,
  exampleFolders,
  exportSets as writeSetsFile,
  importPicture,
  importSetFile,
  installStarter,
  inspectSetFile,
  keepExamples,
  onVaultChanged,
  openVault,
  pickSetFileToOpen,
  pickSetFileToSave,
  removeDeck,
  saveSet,
  shippedExample,
  STARTER_FOLDER,
  updateExamples,
  type SharedFile,
} from '../../vault/tauri.ts'
import { renamedDeckJson, setNameProblem } from '../../vault/vault.ts'
import { canCompact, restoreCompact, setCompact, useCompact } from './compact.ts'
import { Alert, MoveToGroup, NameDialog } from '../shared/Confirm.tsx'
import { Confirm } from '../../lammy-kit/Confirm.tsx'
import { groupId, groupNamed, groupNameProblem, groupOf } from '../sets/folders.ts'
import { plural } from '../sets/format.ts'
import { ContextMenu, type MenuItem, type MenuPoint } from '../../lammy-kit/ContextMenu.tsx'
import { Frame, TODAY, toggleSidebar, type NavRow } from './Frame.tsx'
import { useHoldRepeat } from '../../lammy-kit/hold.ts'
import { isBrandLook, resetLook, updateSettings } from '../../settings.ts'
import { chordOf, HELP_CHORDS } from '../../shortcuts.ts'
import { FONT_THEMES, THEMES } from '../../theme.ts'
import { useArrowNav } from '../../lammy-kit/arrow-nav.ts'
import { KeysPanel } from '../settings/KeysPanel.tsx'
import { Palette, type Command } from '../../lammy-kit/Palette.tsx'
import { PlayScreen } from '../study/PlayScreen.tsx'
import { SetPane, type SetTab } from '../sets/SetPane.tsx'
import { SettingsScreen, useSettings } from '../settings/SettingsScreen.tsx'
import { openReleasePage, useDailyUpdateCheck, useUpdate } from '../update.ts'
import { setMuted, useMuted } from '../study/sound.ts'
import { canZoom, resetZoom, zoomBy, zoomKey } from './zoom.ts'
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
} from '../study/study.ts'
import type { SummaryActions } from '../study/Summary.tsx'
import { TodayPane, type Notice } from '../sets/TodayPane.tsx'
import { VaultScreen } from '../VaultScreen.tsx'
import { Window, Wordmark } from '../../lammy-kit/WindowBar.tsx'
import { Button } from '../../lammy-kit/ui/button.tsx'

type Boot =
  | { status: 'loading' }
  /** No vault is open. `error` says why the last one could not be opened. */
  | { status: 'choose'; error: string | null }
  | { status: 'ready'; study: Study }

/** The frame, with Today or a set open in it, or a sitting, which has the window to itself. */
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

/** A file of sets on its way in: where it is, what it holds, and the folder of the sidebar it goes into, if one was chosen. */
interface Importing {
  source: string
  shared: SharedFile
  into: string | null
}

export function App() {
  const [boot, setBoot] = useState<Boot>({ status: 'loading' })
  const [route, setRoute] = useState<Route>({ name: 'home' })
  /** What is open in the frame: Today, or a set by its id. */
  const [openId, setOpenId] = useState<string>(TODAY)
  const [tab, setTab] = useState<SetTab>('overview')
  /** The panel open over the frame, if one is. */
  const [overlay, setOverlay] = useState<'palette' | 'settings' | null>(null)
  const [asking, setAsking] = useState<'reset' | 'remove' | null>(null)
  /** The right-click menu in the sidebar: for a set by its id, or for the list as a whole. */
  const [menu, setMenu] = useState<{ deckId: string | null; at: MenuPoint } | null>(null)
  /** The set being renamed, by its id. */
  const [renaming, setRenaming] = useState<string | null>(null)
  /** A file of sets, some of which the vault already has, waiting to be let replace them. */
  const [replacing, setReplacing] = useState<Importing | null>(null)
  /** A folder of the sidebar being renamed, by its name. */
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null)
  /** The set being moved to a folder, by its id. */
  const [movingId, setMovingId] = useState<string | null>(null)
  /** Something that went wrong with a set's files, to be told where it happened. */
  const [problem, setProblem] = useState<{ title: string; text: string } | null>(null)
  const muted = useMuted()
  const compact = useCompact()
  const settings = useSettings()
  useDailyUpdateCheck(settings.checkForUpdates)
  const { newer } = useUpdate()
  const { sidebarOpen, theme: themeId, fonts: fontsId, newPerDay } = settings
  const [saveError, setSaveError] = useState<string | null>(null)
  const [offerClosed, setOfferClosed] = useState(false)
  const [staleClosed, setStaleClosed] = useState(false)
  const [kitClosed, setKitClosed] = useState(false)
  useArrowNav()
  useHoldRepeat()

  // Zoom, from anywhere: the first-run screen, the frame, a session, a panel. Heard
  // after the screens, so a key being taken as a new shortcut is not taken here too.
  useEffect(() => {
    if (!canZoom) return
    const onKey = (event: KeyboardEvent) => {
      const ask = event.defaultPrevented ? null : zoomKey(event)
      if (!ask) return
      event.preventDefault()
      if (ask === 'reset') resetZoom()
      else zoomBy(ask === 'in' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** The list of every key, open over whatever is on screen: the frame, a session, Settings. */
  const [keysOpen, setKeysOpen] = useState(false)
  const ready = boot.status === 'ready'
  useEffect(() => {
    if (!ready) return
    // Heard last, after every screen has had its say, so a key being taken as a new shortcut never gets here.
    const onKey = (event: KeyboardEvent) => {
      const chord = chordOf(event)
      if (event.defaultPrevented || !chord || !HELP_CHORDS.includes(chord)) return
      event.preventDefault()
      setKeysOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ready])

  /** `keep` leaves the screen and the chosen set as they are: the same vault is being read again. */
  const open = async (load: () => Promise<Study>, describe: string, keep = false) => {
    if (!keep) setBoot({ status: 'loading' })
    try {
      const study = await load()
      // The browser preview has no folder, so there is nothing to remember.
      if (study.vault.path !== null) rememberVault(study.vault.path)
      setSaveError(null)
      if (!keep) {
        setOfferClosed(false)
        setStaleClosed(false)
        setKitClosed(false)
        setRoute({ name: 'home' })
        setOpenId(TODAY)
        setOverlay(null)
        setAsking(null)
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

  // An edit the person made to a set's own file changes what its items say,
  // and what an item says is what was approved. The person made the change,
  // so it is approved as it stands: each edit is remembered here by what the
  // item will say once the file has been read again, and approved when it does.
  const edited = useRef<{ deckId: string; itemId: string; stamp: string; at: number }[]>([])
  /** Whether edits are being moved into a set's file just now, and the sets whose edits could not be. */
  const moving = useRef(false)
  const unmovable = useRef(new Set<string>())
  const settle = useRef<() => void>(() => {})
  useEffect(() => {
    settle.current()
  })

  // Until a vault is open there is nothing to settle. The open vault's own version is set further down.
  settle.current = () => {}

  if (boot.status === 'loading') {
    return (
      <Window desktop={isDesktop} bar={<Wordmark name="Type Card" />}>
        <main className="screen splash">
          <p className="note">Opening…</p>
        </main>
      </Window>
    )
  }
  if (boot.status === 'choose') {
    return (
      <Window desktop={isDesktop} bar={<Wordmark name="Type Card" />}>
        <VaultScreen error={boot.error} onOpen={openPath} />
      </Window>
    )
  }

  const { study } = boot
  const { vault, progress } = study
  const memory = progress.memory
  const today = dayOf(Date.now())
  const home = () => setRoute({ name: 'home' })
  const keysPanel = keysOpen && <KeysPanel onClose={() => setKeysOpen(false)} />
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
  /** Accept the starter package: every example set, in the folder called `starter sets`. */
  const acceptStarter = async () => {
    if (vault.path === null) return
    const missing = new Set((vault.newExamples ?? []).map((example) => example.folder))
    const folders = await installStarter(
      vault.path,
      exampleFolders().filter((folder) => !missing.has(folder)),
    )
    // Saved before the vault is read again, so the sets come in already in their folder.
    for (const folder of folders) {
      const shipped = await shippedExample(folder)
      if (!shipped) continue
      const id = (JSON.parse(shipped.deckJson) as { id?: unknown }).id
      if (typeof id !== 'string' || study.options[id]?.group) continue
      const options = { ...study.options[id], group: STARTER_FOLDER }
      study.options[id] = options
      await vault.store.saveOptions(id, options)
    }
    closeStarterOffer(vault.path)
    await reread()
    setOpenId(groupId(STARTER_FOLDER))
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
    setOpenId(TODAY)
    setAsking(null)
    await reread()
  }
  /** Why sets cannot be shared or renamed here, or null when they can. */
  const filesLock = vault.path === null ? 'Sets in the browser preview are not files, so they cannot be shared or renamed.' : null
  /** The folder of the sidebar each set is kept in, if any. */
  const groupOfSet = (id: string): string | undefined => study.options[id]?.group
  const groupNames = [...new Set(vault.decks.flatMap((deck) => groupOfSet(deck.id) ?? []))].sort((a, b) => a.localeCompare(b))
  const setsIn = (group: string) => vault.decks.filter((deck) => groupOfSet(deck.id) === group)
  /**
   * Save sets as one file, to send to someone: one set, or a folder's sets
   * with the folder's name. Their progress stays in this vault.
   */
  const shareSets = async (decks: readonly Deck[], group: string | null) => {
    const label = group ?? decks[0]?.name ?? 'Set'
    if (vault.path === null || decks.length === 0) return
    try {
      const folders = decks.map((deck) => {
        const folder = vault.folders[deck.id]
        if (!folder) throw new Error(`could not tell which folder ${deck.name} is in`)
        return folder
      })
      const target = await pickSetFileToSave(label, group ? 'Export folder' : 'Export set')
      if (target) await writeSetsFile(vault.path, folders, group, target)
    } catch (error) {
      setProblem({ title: `${label} could not be exported`, text: message(error) })
    }
  }
  /** Put sets in a folder of the sidebar, made if it is new, or take them out of every folder (null). */
  const moveToGroup = (decks: readonly Deck[], group: string | null) => {
    for (const deck of decks) changeOptions(study, deck, { group: group ?? undefined }, setSaveError)
    refresh()
  }
  /** Give a folder another name. A name another folder has already puts the two together. */
  const renameGroup = (from: string, to: string) => {
    const named = groupNamed(to, groupNames.filter((group) => group !== from))
    moveToGroup(setsIn(from), named)
    if (openId === groupId(from)) setOpenId(groupId(named))
    setRenamingGroup(null)
  }
  /** Take a folder away and leave its sets at the top of the list. Nothing is deleted. */
  const ungroup = (group: string) => {
    moveToGroup(setsIn(group), null)
    if (openId === groupId(group)) setOpenId(TODAY)
  }
  /** Open a set that has just come in, on Check: a set from someone else is looked over before it is studied. */
  const showImported = (id: string) => {
    setOpenId(id)
    setTab('check')
    setAsking(null)
  }
  /**
   * Take in a file someone sent: one set, or a folder of them. Sets the vault
   * already has ask first whether to replace them. `into` puts what comes in
   * in that folder of the sidebar, in place of the folder the file names.
   */
  const importFile = async (into: string | null = null) => {
    if (vault.path === null) return
    try {
      const source = await pickSetFileToOpen()
      if (!source) return
      const shared = await inspectSetFile(source)
      const coming: Importing = { source, shared, into }
      if (shared.sets.some((set) => vault.decks.some((deck) => deck.id === set.id))) setReplacing(coming)
      else await takeIn(coming)
    } catch (error) {
      setProblem({ title: 'The file could not be imported', text: message(error) })
    }
  }
  /**
   * Unpack a file's sets, the ones the vault has in place of its own copies,
   * which keep their progress. Then put them in their folder and open what
   * came in: one set on Check, a folder as a whole.
   */
  const takeIn = async ({ source, shared, into }: Importing) => {
    if (vault.path === null) return
    const replace = Object.fromEntries(
      shared.sets.flatMap((set) => {
        const folder = vault.folders[set.id]
        return folder && vault.decks.some((deck) => deck.id === set.id) ? [[set.id, folder]] : []
      }),
    )
    const imported = await importSetFile(vault.path, source, replace)
    const group = into ?? (shared.group ? groupNamed(shared.group, groupNames) : null)
    if (group) {
      // Saved before the vault is read again, so the sets come in already in their folder.
      for (const set of imported) {
        const options = { ...study.options[set.id], group }
        study.options[set.id] = options
        await vault.store.saveOptions(set.id, options)
      }
    }
    setReplacing(null)
    await reread()
    if (group) {
      setOpenId(groupId(group))
      setAsking(null)
    } else if (imported.length === 1) showImported(imported[0].id)
  }
  /** Give a set a new name in its deck.json. Its id, and so its progress, stay as they are. */
  const renameSet = async (deck: Deck, name: string) => {
    const folder = vault.folders[deck.id]
    const before = vault.sources?.[deck.id]
    if (vault.path === null || !folder || !before) throw new Error('This set cannot be renamed here.')
    await saveSet(vault.path, folder, before, { ...before, deckJson: renamedDeckJson(before.deckJson, name) })
    // One of the app's own examples, renamed, is no longer offered back as the app has it.
    if (exampleFolders().includes(folder)) await keepExamples(vault.path, [{ folder, name }])
    setRenaming(null)
    await reread()
  }
  /** Why a set's files cannot be changed from the app, or null when they can. */
  const lockOf = (deck: Deck): string | null => {
    if (vault.path === null) return 'Sets in the browser preview cannot be changed.'
    if (deck.generated) return 'This set is built by a rule in its deck.json, so it has no list of items to change.'
    if (vault.examples?.has(deck.id)) {
      return 'This set came with the app, which replaces its files when it has a newer copy. To change it, copy its folder under a new name and give the copy a new id.'
    }
    return vault.sources?.[deck.id] ? null : 'The files of this set could not be read.'
  }
  /** Remember that the person changed these items themselves, so the change does not wait to be checked. */
  const expect = (deck: Deck, made: Deck, only?: ReadonlySet<string>) => {
    if (study.options[deck.id]?.approved === undefined) return
    const before = new Map(deck.items.map((item) => [item.id, stampOf(originalOf(item))]))
    for (const item of made.items) {
      const stamp = stampOf(fieldsOf(item))
      if (before.get(item.id) !== stamp && (!only || only.has(item.id))) edited.current.push({ deckId: deck.id, itemId: item.id, stamp, at: Date.now() })
    }
  }
  /** Write a set's changed files and read the vault again. */
  const saveFiles = async (deck: Deck, after: SetSource, made: Deck, only?: ReadonlySet<string>) => {
    const before = vault.sources?.[deck.id]
    const folder = vault.folders[deck.id]
    if (vault.path === null || !before || !folder) throw new Error(`could not tell which files ${deck.name} is in`)
    expect(deck, made, only)
    await saveSet(vault.path, folder, before, after)
    await reread()
  }
  settle.current = () => {
    // Approve the edits whose files have been read back. One that never shows up is forgotten after a while.
    let approved = false
    edited.current = edited.current.filter((entry) => {
      const deck = vault.decks.find((candidate) => candidate.id === entry.deckId)
      const item = deck?.items.find((candidate) => candidate.id === entry.itemId)
      const stamps = deck ? study.options[deck.id]?.approved : undefined
      if (deck && item && stamps && stampOf(originalOf(item)) === entry.stamp) {
        if (stamps[item.id] !== entry.stamp) {
          changeOptions(study, deck, { approved: { ...study.options[deck.id]?.approved, [item.id]: entry.stamp } }, setSaveError)
          approved = true
        }
        return false
      }
      return Date.now() - entry.at < 30_000
    })
    if (approved) setBoot({ status: 'ready', study: { ...study } })
    if (route.name === 'play' || moving.current) return

    // Edits made on the edit page are kept in the vault's database and laid
    // over the set's files. For a set the person made, they belong in the
    // file itself, so they are written into it here and dropped from the
    // database. A set of records, an example set and a set built by a rule
    // keep theirs where they are.
    const deck = vault.decks.find((candidate) => !candidate.cards && lockOf(candidate) === null && Object.keys(study.options[candidate.id]?.edits ?? {}).length > 0)
    const source = deck ? vault.sources?.[deck.id] : undefined
    const set = source ? openSet(source) : null
    if (!deck || !source || !set) return
    const edits = study.options[deck.id]?.edits ?? {}
    let list = set.list
    for (const [id, edit] of Object.entries(edits)) list = withItemEdit(list, id, edit) ?? list
    const judged = judge(set, list)
    // An edit the file cannot take stays where it is, and is not tried again until something changes.
    if (!judged.deck || judged.errors.length > 0 || unmovable.current.has(deck.id)) {
      unmovable.current.add(deck.id)
      return
    }
    moving.current = true
    const made = judged.deck
    changeOptions(study, deck, { edits: {} }, setSaveError)
    void saveFiles(deck, withList(set, source, list), made, new Set(Object.keys(edits)))
      .catch((error: unknown) => {
        // The file was not written, so the edits go back where they were.
        changeOptions(study, deck, { edits }, setSaveError)
        unmovable.current.add(deck.id)
        setSaveError(message(error))
      })
      .finally(() => {
        moving.current = false
      })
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
  /** What is due in one set, and nothing from the others. */
  const reviewSet = (deck: Deck) => play(reviewPlan([deck], memory, dayOf(Date.now())), `${deck.name} · Review`, deck)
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
        return { primary: { label: 'Done', run: home }, secondary: { label: 'Run again', run: () => speedrun(deck) } }
      }
      if (route.plan.kind !== 'lesson' || !deck) return { primary: { label: 'Done', run: home } }
      const hasMore = statusOf(deck, memory, day).fresh.length > 0
      if (!hasMore) return { primary: { label: 'Done', run: home } }
      // Past the day's limit the next lesson is still there, but no longer the default.
      return newItemsLeft(memory, day, newPerDay) > 0
        ? { primary: { label: 'Next lesson', run: () => learn(deck) } }
        : { primary: { label: 'Done', run: home }, secondary: { label: 'One more lesson', run: () => learn(deck) } }
    }
    return (
      <>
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
          onQuit={
            route.plan.kind === 'lesson' && route.deckId !== null
              ? () => {
                  keepPaused(study, route.deckId ?? '', null, setSaveError)
                  home()
                }
              : undefined
          }
          actions={actions}
          onExit={home}
        />
        {keysPanel}
      </>
    )
  }

  const statuses = vault.decks.map((deck) => statusOf(deck, memory, today))
  const dueTotal = statuses.reduce((sum, status) => sum + status.due.length, 0)
  const newLeft = newItemsLeft(memory, today, newPerDay)
  const current = vault.decks.find((deck) => deck.id === openId) ?? null
  /** The open set, when it has items waiting to be looked over. Nothing new from it is taught until then. */
  const toCheck = current && checking.has(current.id) ? current : null
  const refresh = () => setBoot({ status: 'ready', study: { ...study } })
  const report = (error: unknown) => setSaveError(message(error))

  /** Open Today or a set. A set with something to check opens on it. */
  const show = (id: string, on?: SetTab) => {
    setOpenId(id)
    setTab(on ?? (checking.has(id) ? 'check' : 'overview'))
    setAsking(null)
  }
  const check = (deck: Deck) => show(deck.id, 'check')
  const switchVault = isDesktop
    ? () => {
        void vault.store.close().catch(() => {})
        setBoot({ status: 'choose', error: null })
      }
    : null

  /** The letters that act on what is open. Each is also in the palette, which is where they are shown. */
  const onKey = (key: string): boolean => {
    if (key === 'r' && dueTotal > 0) review()
    else if (key === 'c' && toCheck) setTab('check')
    else if (['l', 'p', 's'].includes(key) && toCheck) return false
    else if (key === 'l' && current) learn(current)
    else if (key === 'p' && current) pretest(current)
    else if (key === 's' && current) speedrun(current)
    else if (key === 'g' && current) setTab('mastery')
    else return false
    return true
  }

  const names = (list: readonly { name: string }[]) => list.map((entry) => entry.name).join(', ')
  const notices: Notice[] = [
    ...(saveError ? [{ id: 'save', problem: true, text: `Progress could not be saved: ${saveError}` }] : []),
    ...vault.problems.map((problem) => ({ id: `problem ${problem}`, problem: true, text: problem })),
    ...(vault.starterOffer && vault.path !== null && !offerClosed
      ? [
          {
            id: 'starter',
            text: (
              <>
                Start with some example sets? <b>{names(vault.newExamples ?? [])}</b> go in a folder called {STARTER_FOLDER}.
              </>
            ),
            actions: [
              { label: 'Add starter sets', busyLabel: 'Adding…', run: () => acceptStarter().catch(report) },
              {
                label: 'No thanks',
                run: () => {
                  if (vault.path !== null) closeStarterOffer(vault.path)
                  setOfferClosed(true)
                },
              },
            ],
          },
        ]
      : []),
    ...(offered.length > 0
      ? [
          {
            id: 'examples',
            text: (
              <>
                {offered.length === 1 ? 'A new example set: ' : 'New example sets: '}
                <b>{names(offered)}</b>
              </>
            ),
            actions: [
              { label: 'Add to this vault', busyLabel: 'Adding…', run: () => addSets(offered).catch(report) },
              {
                label: 'Not now',
                run: () => {
                  if (vault.path !== null) declineExamples(vault.path, offered)
                  setOfferClosed(true)
                },
              },
            ],
          },
        ]
      : []),
    ...(stale.length > 0
      ? [
          {
            id: 'stale',
            text: (
              <>
                The app has a newer copy of <b>{names(stale)}</b>. Updating keeps your progress.
              </>
            ),
            actions: [
              {
                label: 'Update',
                busyLabel: 'Updating…',
                run: async () => {
                  if (vault.path !== null) await updateExamples(vault.path, stale).then(reread, report)
                },
              },
              {
                label: 'Keep mine',
                run: async () => {
                  if (vault.path !== null) await keepExamples(vault.path, stale)
                  setStaleClosed(true)
                },
              },
            ],
          },
        ]
      : []),
    ...(offerKit
      ? [
          {
            id: 'kit',
            text: (
              <>
                Files that explain this vault to an agent such as Claude Code: <b>AGENTS.md</b> and a <b>.claude</b> folder
              </>
            ),
            actions: [
              { label: 'Add them', busyLabel: 'Adding…', run: () => addKit().catch(report) },
              {
                label: 'Not now',
                run: () => {
                  if (vault.path !== null) declineAgentKit(vault.path)
                  setKitClosed(true)
                },
              },
            ],
          },
        ]
      : []),
  ]

  // Every action there is, for the palette. A key named here does the same from the frame for the set that is open.
  const commands: Command[] = [
    ...(dueTotal > 0 ? [{ label: `Review everything due (${dueTotal})`, keys: 'R', run: review }] : []),
    { label: 'Open: Today', run: () => show(TODAY) },
    ...vault.decks.flatMap((deck, index): Command[] => {
      const status = statuses[index]
      const waiting = checking.get(deck.id)
      const lesson = lessonLength(deck, status.fresh)
      return [
        { label: `Open: ${deck.name}`, run: () => show(deck.id) },
        ...(waiting ? [{ label: `Check: ${deck.name}`, keys: 'C', run: () => check(deck) }] : []),
        ...(status.due.length > 0 ? [{ label: `Review: ${deck.name} (${status.due.length})`, run: () => reviewSet(deck) }] : []),
        ...(!waiting && study.paused.has(deck.id) ? [{ label: `Resume lesson: ${deck.name}`, keys: 'L', run: () => learn(deck) }] : []),
        // A lesson left with Escape is kept as it was. Dropping it lets the next one start afresh, with the set as it is now.
        ...(study.paused.has(deck.id)
          ? [
              {
                label: `Drop lesson: ${deck.name}`,
                run: () => {
                  keepPaused(study, deck.id, null, setSaveError)
                  refresh()
                },
              },
            ]
          : []),
        ...(!waiting && !study.paused.has(deck.id) && lesson > 0 ? [{ label: `Learn: ${deck.name}`, keys: 'L', run: () => learn(deck) }] : []),
        ...(!waiting && status.untested.length > 0 ? [{ label: `Pre-test: ${deck.name}`, keys: 'P', run: () => pretest(deck) }] : []),
        ...(!waiting ? [{ label: `Speedrun: ${deck.name}`, keys: 'S', run: () => speedrun(deck) }] : []),
        { label: `Mastery: ${deck.name}`, keys: 'G', run: () => show(deck.id, 'mastery') },
        { label: `Mix-ups: ${deck.name}`, run: () => show(deck.id, 'mixups') },
        { label: `Items: ${deck.name}`, run: () => show(deck.id, 'items') },
        { label: `Answers: ${deck.name}`, run: () => show(deck.id, 'answers') },
        ...(filesLock === null
          ? [
              { label: `Export: ${deck.name}`, run: () => void shareSets([deck], null) },
              { label: `Rename: ${deck.name}`, run: () => setRenaming(deck.id) },
              { label: `Move to folder: ${deck.name}`, run: () => setMovingId(deck.id) },
            ]
          : []),
        {
          label: `Reset progress: ${deck.name}`,
          run: () => {
            show(deck.id, 'overview')
            setAsking('reset')
          },
        },
        {
          label: `Delete set: ${deck.name}`,
          run: () => {
            show(deck.id, 'overview')
            setAsking('remove')
          },
        },
      ]
    }),
    ...(filesLock === null ? [{ label: 'Import a set', run: () => void importFile() }] : []),
    ...groupNames.flatMap((group) => [
      { label: `Open folder: ${group}`, run: () => show(groupId(group)) },
      ...(filesLock === null ? [{ label: `Export folder: ${group}`, run: () => void shareSets(setsIn(group), group) }] : []),
      { label: `Rename folder: ${group}`, run: () => setRenamingGroup(group) },
      { label: `Remove folder: ${group}`, run: () => ungroup(group) },
    ]),
    { label: 'Settings', keys: 'Ctrl+,', run: () => setOverlay('settings') },
    // The status bar's notice, for the keyboard.
    ...(newer ? [{ label: `Get version ${newer}`, run: () => openReleasePage(newer) }] : []),
    { label: 'Keys and shortcuts', keys: 'F1', run: () => setKeysOpen(true) },
    { label: sidebarOpen ? 'Sidebar: hide' : 'Sidebar: show', keys: 'Ctrl+B', run: toggleSidebar },
    ...(canZoom
      ? [
          { label: 'Zoom: in', keys: 'Ctrl+=', run: () => zoomBy(1) },
          { label: 'Zoom: out', keys: 'Ctrl+-', run: () => zoomBy(-1) },
          ...(settings.zoom !== 100 ? [{ label: 'Zoom: back to 100%', keys: 'Ctrl+0', run: resetZoom }] : []),
        ]
      : []),
    ...THEMES.filter((theme) => theme.id !== themeId).map((theme) => ({ label: `Theme: ${theme.name}`, run: () => updateSettings({ theme: theme.id }) })),
    ...FONT_THEMES.filter((fonts) => fonts.id !== fontsId).map((fonts) => ({ label: `Fonts: ${fonts.name}`, run: () => updateSettings({ fonts: fonts.id }) })),
    ...(isBrandLook(settings) ? [] : [{ label: 'Appearance: reset to the brand colours and fonts', run: resetLook }]),
    { label: muted ? 'Sound: turn on' : 'Sound: turn off', keys: 'F2', run: () => setMuted(!muted) },
    ...(canCompact ? [{ label: compact ? 'Window: full size' : 'Window: compact, on top', keys: 'F3', run: () => void setCompact(!compact) }] : []),
    ...(switchVault ? [{ label: 'Switch vault', run: switchVault }] : []),
    // The other vaults opened on this computer, each one step away.
    ...(isDesktop
      ? knownVaults()
          .filter((path) => path !== vault.path)
          .map((path) => ({
            label: `Open vault: ${vaultName(path)}`,
            run: () => {
              void vault.store.close().catch(() => {})
              void openPath(path)
            },
          }))
      : []),
    ...(vault.agentKit === 'absent' && vault.path !== null ? [{ label: 'Add the files for agents to this vault', run: () => void addKit().catch(report) }] : []),
    ...(vault.newExamples ?? []).map((example) => ({ label: `Add example set: ${example.name}`, run: () => void addSets([example]).catch(report) })),
  ]

  /** What is due in a folder's sets, and nothing from the others. */
  const reviewGroup = (group: string) => play(reviewPlan(setsIn(group), memory, dayOf(Date.now())), `${group} · Review`, null)
  /** The lines of the sidebar's menus: a folder's, a set's, and the whole list's, which is Import. */
  const menuFor = (id: string | null): MenuItem[] => {
    const group = id === null ? null : groupOf(id)
    if (group !== null) {
      return [
        { label: 'Export folder…', run: () => void shareSets(setsIn(group), group), disabled: filesLock ?? undefined },
        { label: 'Rename folder…', run: () => setRenamingGroup(group) },
        { label: 'Import into this folder…', run: () => void importFile(group), disabled: filesLock ?? undefined },
        { label: 'Remove folder, keep its sets', divided: true, run: () => ungroup(group) },
      ]
    }
    const deck = id === null ? undefined : vault.decks.find((candidate) => candidate.id === id)
    const importLine: MenuItem = { label: 'Import a set…', run: () => void importFile(), disabled: filesLock ?? undefined, divided: deck !== undefined }
    if (!deck) return [importLine]
    return [
      { label: 'Export…', run: () => void shareSets([deck], null), disabled: filesLock ?? undefined },
      { label: 'Rename…', run: () => setRenaming(deck.id), disabled: filesLock ?? (vault.sources?.[deck.id] ? undefined : 'This set cannot be renamed here.') },
      { label: 'Move to folder…', run: () => setMovingId(deck.id) },
      {
        label: 'Reset progress…',
        run: () => {
          show(deck.id, 'overview')
          setAsking('reset')
        },
      },
      {
        label: 'Delete…',
        danger: true,
        run: () => {
          show(deck.id, 'overview')
          setAsking('remove')
        },
      },
      importLine,
    ]
  }
  const menuLabel = menu?.deckId ? (groupOf(menu.deckId) ?? vault.decks.find((deck) => deck.id === menu.deckId)?.name ?? 'Set') : 'Sets'
  const renamingDeck = renaming ? vault.decks.find((deck) => deck.id === renaming) : undefined
  const movingDeck = movingId ? vault.decks.find((deck) => deck.id === movingId) : undefined
  const replaced = replacing ? replacing.shared.sets.flatMap((set) => vault.decks.filter((deck) => deck.id === set.id)) : []
  /** The folder of the sidebar that is open, while it has sets in it. */
  const openGroup = groupOf(openId)
  const groupHere = openGroup !== null && groupNames.includes(openGroup) ? openGroup : null
  const groupDecks = groupHere ? setsIn(groupHere) : []

  const rows: NavRow[] = statuses.map((status) => ({
    id: status.deck.id,
    name: status.deck.name,
    due: status.due.length,
    check: checking.get(status.deck.id)?.waiting.size ?? 0,
    group: groupOfSet(status.deck.id),
  }))

  return (
    <>
      <Frame
        vaultName={vault.name}
        vaultPath={vault.path}
        rows={rows}
        open={current ? current.id : groupHere ? groupId(groupHere) : TODAY}
        onOpen={show}
        dueTotal={dueTotal}
        newDone={Math.max(0, newPerDay - newLeft)}
        newLimit={newPerDay}
        saveError={saveError}
        onPalette={() => setOverlay('palette')}
        onSettings={() => setOverlay('settings')}
        onKeys={() => setKeysOpen(true)}
        onSwitchVault={switchVault}
        onKey={onKey}
        onMenu={(deckId, at) => setMenu({ deckId, at })}
        onMoveToGroup={(id, group) => {
          const deck = vault.decks.find((candidate) => candidate.id === id)
          if (deck && (groupOfSet(id) ?? null) !== group) moveToGroup([deck], group)
        }}
      >
        {current ? (
          <SetPane
            key={current.id}
            deck={current}
            memory={memory}
            attempts={study.log}
            today={today}
            status={statuses[vault.decks.indexOf(current)]}
            checking={checking.get(current.id)}
            paused={study.paused.get(current.id)}
            original={originalOf}
            tab={tab}
            onTab={setTab}
            asking={asking}
            onAsk={setAsking}
            isExample={exampleFolders().includes(vault.folders[current.id] ?? '')}
            inBrowser={vault.path === null}
            onReset={() => resetDeck(current)}
            onRemove={() => removeSet(current)}
            defaultLessonSize={defaultLessonSize(current)}
            onLessonSize={(size) => {
              changeOptions(study, current, { lessonSize: size ?? undefined }, setSaveError)
              refresh()
            }}
            defaultNewOrder={defaultNewOrder(current)}
            onNewOrder={(newOrder) => {
              changeOptions(study, current, { newOrder }, setSaveError)
              refresh()
            }}
            turnedOff={study.options[current.id]?.turnedOff ?? {}}
            onTurnedOff={(turnedOff) => {
              changeOptions(study, current, { turnedOff }, setSaveError)
              refresh()
            }}
            editor={editor}
            source={vault.sources?.[current.id]}
            locked={lockOf(current)}
            onSaveItems={(after, made) => saveFiles(current, after, made)}
            onPickPicture={vault.path !== null && vault.folders[current.id] ? () => importPicture(vault.path ?? '', vault.folders[current.id]) : null}
            onReview={() => reviewSet(current)}
            onLearn={() => learn(current)}
            onPretest={() => pretest(current)}
            onSpeedrun={() => speedrun(current)}
            onApprove={() => {
              approveDeck(study, current, setSaveError)
              setTab('overview')
              refresh()
            }}
          />
        ) : groupHere ? (
          <TodayPane
            key={groupId(groupHere)}
            title={groupHere}
            summary={plural(groupDecks.length, 'set')}
            extra={
              <>
                <Button variant="quiet" disabled={filesLock !== null} title={filesLock ?? undefined} onClick={() => void shareSets(groupDecks, groupHere)}>
                  Export folder
                </Button>
                <Button variant="quiet" onClick={() => setRenamingGroup(groupHere)}>
                  Rename
                </Button>
              </>
            }
            statuses={statuses.filter((status) => groupOfSet(status.deck.id) === groupHere)}
            checking={checking}
            paused={study.paused}
            newLeft={newLeft}
            newLimit={newPerDay}
            notices={[]}
            onOpen={(deck) => show(deck.id)}
            onReview={() => reviewGroup(groupHere)}
            onReviewSet={reviewSet}
            onLearn={learn}
            onCheck={check}
          />
        ) : (
          <TodayPane
            statuses={statuses}
            checking={checking}
            paused={study.paused}
            newLeft={newLeft}
            newLimit={newPerDay}
            notices={notices}
            onOpen={(deck) => show(deck.id)}
            onReview={review}
            onReviewSet={reviewSet}
            onLearn={learn}
            onCheck={check}
          />
        )}
      </Frame>
      {overlay === 'palette' && <Palette commands={commands} onClose={() => setOverlay(null)} label="Go to or run" fieldLabel="Set or action" placeholder="Type a set or an action…" emptyText="Nothing by that name" />}
      {overlay === 'settings' && (
        <SettingsScreen
          decks={vault.decks}
          agentKit={vault.agentKit && vault.path !== null ? { state: vault.agentKit, path: vault.path, onAdd: addKit } : null}
          onExit={() => setOverlay(null)}
        />
      )}
      {keysPanel}
      {menu && <ContextMenu at={menu.at} label={menuLabel} items={menuFor(menu.deckId)} onClose={() => setMenu(null)} />}
      {renamingDeck && (
        <NameDialog
          title="Rename set"
          value={renamingDeck.name}
          problem={setNameProblem}
          action="Rename"
          busyAction="Renaming…"
          onSubmit={(name) => renameSet(renamingDeck, name)}
          onCancel={() => setRenaming(null)}
        />
      )}
      {renamingGroup !== null && (
        <NameDialog
          title="Rename folder"
          value={renamingGroup}
          problem={groupNameProblem}
          action="Rename"
          busyAction="Renaming…"
          onSubmit={(name) => renameGroup(renamingGroup, name)}
          onCancel={() => setRenamingGroup(null)}
        />
      )}
      {movingDeck && (
        <MoveToGroup
          name={movingDeck.name}
          current={groupOfSet(movingDeck.id) ?? null}
          groups={groupNames}
          problem={groupNameProblem}
          onMove={(group) => {
            moveToGroup([movingDeck], group === null ? null : groupNamed(group, groupNames))
            setMovingId(null)
          }}
          onCancel={() => setMovingId(null)}
        />
      )}
      {replacing && (
        <Confirm
          title={replaced.length === 1 ? `Replace ${replaced[0].name}?` : `Replace ${replaced.length} sets?`}
          action="Replace"
          busyLabel="Replacing…"
          onConfirm={() => takeIn(replacing)}
          onCancel={() => setReplacing(null)}
        >
          <p>
            This vault already has {replaced.length === 1 ? 'this set' : replaced.map((deck) => deck.name).join(', ')}. The copies in the file take
            their place, and the old files go to the Recycle Bin, from where they can be put back. Your progress on them is kept.
          </p>
        </Confirm>
      )}
      {problem && (
        <Alert title={problem.title} onClose={() => setProblem(null)}>
          <p>{problem.text}</p>
        </Alert>
      )}
    </>
  )
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
