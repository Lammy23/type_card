import { parseDeck } from '../core/deck.ts'
import type { SetSource } from '../core/set-edit.ts'
import type { Deck } from '../core/types.ts'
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

function parseJson(text: string, file: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`${file} is not valid JSON (${error instanceof Error ? error.message : String(error)})`)
  }
}
