import { Memory } from '../core/memory.ts'
import { Progress } from '../core/progress.ts'
import { createScheduler, type Scheduler } from '../core/scheduler.ts'
import type { SavedSession } from '../core/session.ts'
import type { Attempt, Deck, Item } from '../core/types.ts'
import type { DeckOptions } from '../storage/store.ts'
import type { Vault } from '../vault/index.ts'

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
 * Change some of a set's options, put them into effect at once and keep them
 * in the vault. A field set to undefined goes back to the set's default.
 */
export function changeOptions(study: Study, deck: Deck, change: Partial<DeckOptions>, onSaveError: (message: string) => void): void {
  const next: DeckOptions = { ...study.options[deck.id], ...change }
  if (next.lessonSize === undefined || next.lessonSize === defaultLessonSize(deck)) delete next.lessonSize
  if (next.turnedOff) {
    const kept = Object.entries(next.turnedOff).filter(([, answers]) => answers.length > 0)
    if (kept.length > 0) next.turnedOff = Object.fromEntries(kept)
    else delete next.turnedOff
  } else delete next.turnedOff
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

/** Each item's answers as the set's own files give them, before any are turned off. */
const fileAnswers = new WeakMap<Item, string[]>()

/** Every answer an item's files list, turned off or not. */
export function allAnswers(item: Item): string[] {
  return fileAnswers.get(item) ?? item.answers
}

/** Put a set's chosen options into effect. Options left out go back to the set's defaults. */
export function applyOptions(deck: Deck, options: DeckOptions): void {
  if (!fileLessonSize.has(deck)) fileLessonSize.set(deck, deck.lessonSize)
  deck.lessonSize = options.lessonSize ?? defaultLessonSize(deck)
  for (const item of deck.items) {
    if (!fileAnswers.has(item)) fileAnswers.set(item, [...item.answers])
    const all = allAnswers(item)
    const off = new Set(options.turnedOff?.[item.id] ?? [])
    // The first answer is the one shown and taught. It cannot be turned off.
    item.answers = all.filter((answer, index) => index === 0 || !off.has(answer))
  }
}

/** The smallest and largest lesson a set can be given. */
export const LESSON_SIZES = { min: 1, max: 50 } as const
