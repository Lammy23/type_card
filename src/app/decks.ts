import { parseDeck } from '../core/deck.ts'
import type { Deck } from '../core/types.ts'

/**
 * The starter sets, bundled from the repository's decks/ folder. M2 replaces
 * this with a loader that reads the deck folders on disk through Tauri.
 */
const deckFiles = import.meta.glob<unknown>('../../decks/*/deck.json', { eager: true, import: 'default' })
const itemFiles = import.meta.glob<unknown>('../../decks/*/items.json', { eager: true, import: 'default' })

export interface LoadedDecks {
  decks: Deck[]
  /** One message for each set that could not be read. */
  problems: string[]
}

export function loadDecks(): LoadedDecks {
  const decks: Deck[] = []
  const problems: string[] = []
  for (const [path, raw] of Object.entries(deckFiles)) {
    const folder = path.slice(0, path.lastIndexOf('/'))
    try {
      decks.push(parseDeck(raw, itemFiles[`${folder}/items.json`]))
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error))
    }
  }
  // Times tables first: it is the set this milestone is built around.
  decks.sort((a, b) => Number(b.id === 'times-tables') - Number(a.id === 'times-tables') || a.name.localeCompare(b.name))
  return { decks, problems }
}
