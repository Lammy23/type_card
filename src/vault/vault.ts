import { parseDeck } from '../core/sets/deck.ts'
import type { SetSource } from '../core/sets/set-edit.ts'
import type { Deck } from '../core/sets/types.ts'
import type { Store } from '../storage/store.ts'

/**
 * A vault is the folder a person keeps their sets in, with their progress
 * beside them. This is what the rest of the app sees of it.
 */
export interface Vault {
  name: string
  /** The folder on disk. Null in the browser preview, which has no folder. */
  path: string | null
  decks: Deck[]
  /** One message for each set that could not be read. */
  problems: string[]
  store: Store
  /** The folder each set was read from, by set id. */
  folders: Record<string, string>
  /** Each set's two files as they were read, by set id. Absent where sets are not files that can be written. */
  sources?: Record<string, SetSource>
  /**
   * Ids of the sets that are the app's own example sets, with their files
   * exactly as the app ships them. They need no checking by the person.
   */
  trusted?: ReadonlySet<string>
  /**
   * Ids of the sets that came from the app's examples, whether or not their
   * files still match. One of these that has never been approved is an older
   * copy from an earlier version of the app, not something new to look over.
   */
  examples?: ReadonlySet<string>
  /** Whether the vault has the files that explain it to an agent. Absent where there is no folder to put them in. */
  agentKit?: 'present' | 'absent'
  /** Example sets the app has and this vault does not. `fresh` ones have not been offered before. */
  newExamples?: { folder: string; name: string; fresh: boolean }[]
  /** A new vault, made without sets, is waiting to be offered the starter set package. */
  starterOffer?: boolean
  /** Example sets in this vault whose files are older than the app's own copy. */
  staleExamples?: { folder: string; name: string }[]
}

/** The files of one set, before they are checked. */
export interface DeckSource {
  folder: string
  deckJson: string
  itemsJson: string | null
  /** Turns a path inside the set's folder into an address the app can load. */
  asset: (relative: string) => string | undefined
}

/** Check each set's files. A set with a mistake in it is reported, not loaded. */
export function readDecks(sources: readonly DeckSource[]): { decks: Deck[]; problems: string[]; folders: Record<string, string> } {
  const decks: Deck[] = []
  const folders: Record<string, string> = {}
  const problems: string[] = []
  for (const source of sources) {
    try {
      const deck = parseDeck(
        parseJson(source.deckJson, 'deck.json'),
        source.itemsJson === null ? undefined : parseJson(source.itemsJson, 'items.json'),
        { asset: source.asset },
      )
      if (decks.some((other) => other.id === deck.id)) {
        throw new Error(`another set already uses the id "${deck.id}"`)
      }
      decks.push(deck)
      folders[deck.id] = source.folder
    } catch (error) {
      problems.push(`${source.folder}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  decks.sort((a, b) => a.name.localeCompare(b.name))
  return { decks, problems, folders }
}

/**
 * The content of a set's two JSON files, with layout and line endings set
 * aside, so a copy of the same set compares equal however it was saved.
 */
export function deckSignature(deckJson: string, itemsJson: string | null): string {
  const tidy = (text: string | null) => {
    if (text === null) return null
    try {
      return JSON.stringify(JSON.parse(text))
    } catch {
      return text
    }
  }
  return JSON.stringify([tidy(deckJson), tidy(itemsJson)])
}

/** The extension of a set saved as one file to share. The file is a zip of the set's folder. */
export const SET_FILE_EXTENSION = 'typecard'

/** The file a set is offered to be saved as: its name, with what Windows refuses in a file name left out. */
export function setFileName(name: string): string {
  const safe = name
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim()
  return `${safe || 'Set'}.${SET_FILE_EXTENSION}`
}

/** The longest a set's name may be. */
export const SET_NAME_MAX = 80

/** What is wrong with a name for a set, or null if it will do. */
export function setNameProblem(name: string): string | null {
  const trimmed = name.trim()
  if (trimmed === '') return 'Give the set a name.'
  if (trimmed.length > SET_NAME_MAX) return `Keep the name to ${SET_NAME_MAX} characters.`
  return null
}

/**
 * A set's deck.json with a new name and nothing else changed. It is written
 * back with two spaces of indent, as the app writes every deck.json.
 */
export function renamedDeckJson(deckJson: string, name: string): string {
  const deck = parseJson(deckJson, 'deck.json')
  if (!deck || typeof deck !== 'object' || Array.isArray(deck)) throw new Error('deck.json does not hold a set')
  const renamed = { ...(deck as Record<string, unknown>), name: name.trim() }
  return `${JSON.stringify(renamed, null, 2)}${deckJson.endsWith('\n') ? '\n' : ''}`
}

function parseJson(text: string, file: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`${file} is not valid JSON (${error instanceof Error ? error.message : String(error)})`)
  }
}
