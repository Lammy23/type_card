import { parseDeck } from '../core/deck.ts'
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
  /** Example sets the app has that this vault does not. Only a vault on disk has any. */
  newExamples?: { folder: string; name: string }[]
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
export function readDecks(sources: readonly DeckSource[]): { decks: Deck[]; problems: string[] } {
  const decks: Deck[] = []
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
    } catch (error) {
      problems.push(`${source.folder}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  decks.sort((a, b) => a.name.localeCompare(b.name))
  return { decks, problems }
}

function parseJson(text: string, file: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`${file} is not valid JSON (${error instanceof Error ? error.message : String(error)})`)
  }
}
