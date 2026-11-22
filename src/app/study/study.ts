import { Memory } from '../../core/study/memory.ts'
import { Progress } from '../../core/study/progress.ts'
import { createScheduler, type Scheduler } from '../../core/study/scheduler.ts'
import type { SavedSession } from '../../core/study/session.ts'
import { fieldsOf, withEdit, type ItemEdit, type ItemFields } from '../../core/sets/edit.ts'
import { checkingOf, stampsOf, type Approved, type Checking } from '../../core/study/review.ts'
import type { Attempt, Deck, Item, NewOrder } from '../../core/sets/types.ts'
import type { DeckOptions } from '../../storage/store.ts'
import type { Vault } from '../../vault/index.ts'

/** An open vault together with the progress rebuilt from its log. */
export interface Study {
  vault: Vault
  progress: Progress
  /** The whole attempt log, oldest first, kept up to date as cards are played. Speedrun times and mix-ups are read from it. */
  log: Attempt[]
  /** Each set's unfinished lesson, by set id. Learn on that set takes it up where it stopped. */
  paused: Map<string, SavedSession>
  /** The options chosen for each set, by set id. A set with none chosen is absent. */
  options: Record<string, DeckOptions>
}

let scheduler: Promise<Scheduler> | null = null

/**
 * Read a vault's attempt log and replay it into today's state. From here on
 * every attempt is judged in memory at once and written to the log behind it.
 */
export async function openStudy(vault: Vault, onSaveError: (message: string) => void): Promise<Study> {
  scheduler ??= createScheduler()
  const [rules, attempts, options, saved] = await Promise.all([
    scheduler,
    vault.store.load(),
    vault.store.loadOptions(),
    vault.store.loadPaused(),
  ])
  const paused = new Map<string, SavedSession>()
  for (const [deckId, state] of Object.entries(saved)) if (isSavedLesson(state)) paused.set(deckId, state)
  for (const deck of vault.decks) applyOptions(deck, options[deck.id] ?? {})
  approveKnown(vault, options, new Set(attempts.map((attempt) => attempt.deckId)), onSaveError)
  const memory = Memory.replay(rules, vault.decks, attempts)
  const log = [...attempts]
  const progress = new Progress(memory, (attempt) => {
    log.push(attempt)
    vault.store.append(attempt).catch((error: unknown) => {
      onSaveError(error instanceof Error ? error.message : String(error))
    })
  })
  return { vault, progress, log, paused, options }
}

/**
 * Approve the sets that need no looking over, without asking. The app's own
 * example sets, while their files are as the app ships them, are approved
 * however often those files are updated. A set that was in the vault before
 * sets had to be approved is taken as approved the first time it is seen:
 * one that has been studied, or an older copy of an example.
 */
function approveKnown(vault: Vault, options: Record<string, DeckOptions>, studied: ReadonlySet<string>, onSaveError: (message: string) => void): void {
  for (const deck of vault.decks) {
    const before = options[deck.id]?.approved
    const trusted = vault.trusted?.has(deck.id) ?? false
    const wasHere = studied.has(deck.id) || (vault.examples?.has(deck.id) ?? false)
    if (!trusted && (before !== undefined || !wasHere)) continue
    const stamps = stampsOf(deck.items, originalOf)
    if (before !== undefined && sameStamps(before, stamps)) continue
    options[deck.id] = { ...options[deck.id], approved: stamps }
    vault.store.saveOptions(deck.id, options[deck.id]).catch((error: unknown) => {
      onSaveError(error instanceof Error ? error.message : String(error))
    })
  }
}

function sameStamps(a: Approved, b: Approved): boolean {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

/** Whether a set is waiting to be looked over, and which of its items are. */
export function checkingFor(study: Study, deck: Deck): Checking {
  return checkingOf(deck.items, originalOf, study.options[deck.id]?.approved)
}

/** Approve every item of a set as its files have it now. */
export function approveDeck(study: Study, deck: Deck, onSaveError: (message: string) => void): void {
  changeOptions(study, deck, { approved: stampsOf(deck.items, originalOf) }, onSaveError)
}

/**
 * Change some of a set's options, put them into effect at once and keep them
 * in the vault. A field set to undefined goes back to the set's default.
 */
export function changeOptions(study: Study, deck: Deck, change: Partial<DeckOptions>, onSaveError: (message: string) => void): void {
  const next: DeckOptions = { ...study.options[deck.id], ...change }
  if (next.lessonSize === undefined || next.lessonSize === defaultLessonSize(deck)) delete next.lessonSize
  if (next.newOrder === undefined || next.newOrder === defaultNewOrder(deck)) delete next.newOrder
  if (next.group === undefined || next.group.trim() === '') delete next.group
  if (next.turnedOff) {
    const kept = Object.entries(next.turnedOff).filter(([, answers]) => answers.length > 0)
    if (kept.length > 0) next.turnedOff = Object.fromEntries(kept)
    else delete next.turnedOff
  } else delete next.turnedOff
  if (next.edits) {
    const kept = Object.entries(next.edits).filter(([, edit]) => Object.keys(edit).length > 0)
    if (kept.length > 0) next.edits = Object.fromEntries(kept)
    else delete next.edits
  } else delete next.edits
  if (Object.keys(next).length > 0) study.options[deck.id] = next
  else delete study.options[deck.id]
  applyOptions(deck, next)
  study.vault.store.saveOptions(deck.id, next).catch((error: unknown) => {
    onSaveError(error instanceof Error ? error.message : String(error))
  })
}

/**
 * Keep a set's unfinished lesson, in memory at once and in the vault behind
 * it, or forget it once it is finished. Null forgets.
 */
export function keepPaused(study: Study, deckId: string, saved: SavedSession | null, onSaveError: (message: string) => void): void {
  if (saved) study.paused.set(deckId, saved)
  else if (study.paused.has(deckId)) study.paused.delete(deckId)
  else return
  study.vault.store.savePaused(deckId, saved).catch((error: unknown) => {
    onSaveError(error instanceof Error ? error.message : String(error))
  })
}

/** Only a lesson in the shape this version saves is taken up. Anything else starts afresh. */
function isSavedLesson(state: unknown): state is SavedSession {
  if (!state || typeof state !== 'object') return false
  const candidate = state as Partial<SavedSession>
  return candidate.version === 1 && candidate.kind === 'lesson' && Array.isArray(candidate.queue?.entries)
}

/** The lesson size each set's own files ask for, before any choice made in the app. */
const fileLessonSize = new WeakMap<Deck, number>()

/** What a set's files say, whatever has been chosen since. */
export function defaultLessonSize(deck: Deck): number {
  return fileLessonSize.get(deck) ?? deck.lessonSize
}

/** Each item as the set's own files give it, before any edit or turned-off answer. */
const fileFields = new WeakMap<Item, ItemFields>()
/** Each item's answers after edits, before any are turned off. */
const editedAnswers = new WeakMap<Item, string[]>()

/** Every answer an item accepts once edits are laid over its files, turned off or not. */
export function allAnswers(item: Item): string[] {
  return editedAnswers.get(item) ?? item.answers
}

/** An item as its set's files give it, whatever has been changed in the app since. */
export function originalOf(item: Item): ItemFields {
  return fileFields.get(item) ?? fieldsOf(item)
}

/** The order of new items each set's own files ask for. */
const fileNewOrder = new WeakMap<Deck, NewOrder>()

/** The order of new items a set's files give, whatever has been chosen since. */
export function defaultNewOrder(deck: Deck): NewOrder {
  return fileNewOrder.get(deck) ?? deck.newOrder
}

/** Put a set's chosen options into effect. Options left out go back to the set's defaults. */
export function applyOptions(deck: Deck, options: DeckOptions): void {
  if (!fileLessonSize.has(deck)) fileLessonSize.set(deck, deck.lessonSize)
  deck.lessonSize = options.lessonSize ?? defaultLessonSize(deck)
  if (!fileNewOrder.has(deck)) fileNewOrder.set(deck, deck.newOrder)
  deck.newOrder = options.newOrder ?? defaultNewOrder(deck)
  for (const item of deck.items) {
    if (!fileFields.has(item)) fileFields.set(item, fieldsOf(item))
    const fields = withEdit(originalOf(item), options.edits?.[item.id])
    editedAnswers.set(item, fields.answers)
    if (fields.clue === undefined) delete item.clue
    else item.clue = fields.clue
    if (fields.explain === undefined) delete item.explain
    else item.explain = fields.explain
    item.prompt = fields.prompt
    const off = new Set(options.turnedOff?.[item.id] ?? [])
    // The first answer is the one shown and taught. It cannot be turned off.
    item.answers = fields.answers.filter((answer, index) => index === 0 || !off.has(answer))
  }
}

/** The smallest and largest lesson a set can be given. */
export const LESSON_SIZES = { min: 1, max: 50 } as const

/** What the edit page needs about one question. */
export interface ItemState {
  /** As the set's files give it. */
  original: ItemFields
  /** The change kept for it, if any. */
  edit: ItemEdit | undefined
  /** Its other answers that are turned off. */
  turnedOff: string[]
}

/** Opens and saves the edit page for a question. The screens get one from the app. */
export interface ItemEditor {
  state(deck: Deck, item: Item): ItemState
  save(deck: Deck, item: Item, edit: ItemEdit, turnedOff: string[]): void
}

export function itemState(study: Study, deck: Deck, item: Item): ItemState {
  const options = study.options[deck.id]
  return { original: originalOf(item), edit: options?.edits?.[item.id], turnedOff: [...(options?.turnedOff?.[item.id] ?? [])] }
}

/** Keep a question's edit and its turned-off answers. An empty edit takes the change away. */
export function saveItem(
  study: Study,
  deck: Deck,
  item: Item,
  edit: ItemEdit,
  turnedOff: string[],
  onSaveError: (message: string) => void,
): void {
  const options = study.options[deck.id] ?? {}
  const edits = { ...options.edits }
  if (Object.keys(edit).length > 0) edits[item.id] = edit
  else delete edits[item.id]
  const off = { ...options.turnedOff }
  if (turnedOff.length > 0) off[item.id] = turnedOff
  else delete off[item.id]
  changeOptions(study, deck, { edits, turnedOff: off }, onSaveError)
}
