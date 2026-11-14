import { MemoryStore } from '../storage/memory.ts'
import { exampleFiles } from './examples.ts'
import { readDecks, type DeckSource, type Vault } from './vault.ts'

const PROGRESS_KEY = 'typecard.preview.attempts'
const HIDDEN_KEY = 'typecard.preview.hidden'
const OPTIONS_KEY = 'typecard.preview.options'
const PAUSED_KEY = 'typecard.preview.paused'

/** Example folders removed from the preview. They stay out until added again. */
function hidden(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]') as unknown
    return Array.isArray(list) ? list.filter((entry): entry is string => typeof entry === 'string') : []
  } catch {
    return []
  }
}

function setHidden(folders: readonly string[]): void {
  localStorage.setItem(HIDDEN_KEY, JSON.stringify([...new Set(folders)]))
}

/**
 * The stand-in vault for an ordinary browser tab, where there is no folder to
 * open: the example sets, with progress kept in this browser's storage. It
 * always shows the app's current copy of each set, so it is never stale.
 */
export async function openBrowserVault(): Promise<Vault> {
  const files = exampleFiles()
  const urlOf = new Map(files.map((file) => [file.path, file.url]))
  const text = async (path: string) => {
    const url = urlOf.get(path)
    return url === undefined ? null : (await fetch(url)).text()
  }

  const folders = files.filter((file) => /^[^/]+\/deck\.json$/.test(file.path)).map((file) => file.path.split('/')[0])
  const removed = new Set(hidden())
  const sources: DeckSource[] = []
  const missing: { folder: string; name: string; fresh: boolean }[] = []
  for (const folder of folders.sort()) {
    const deckJson = (await text(`${folder}/deck.json`)) ?? ''
    if (removed.has(folder)) {
      let name = folder
      try {
        const parsed = JSON.parse(deckJson) as { name?: unknown }
        if (typeof parsed.name === 'string') name = parsed.name
      } catch {
        // The folder name will do.
      }
      missing.push({ folder, name, fresh: false })
      continue
    }
    sources.push({
      folder,
      deckJson,
      itemsJson: await text(`${folder}/items.json`),
      asset: (relative) => urlOf.get(`${folder}/${relative}`),
    })
  }

  const store = new MemoryStore(
    {
      read: () => localStorage.getItem(PROGRESS_KEY),
      write: (value) => localStorage.setItem(PROGRESS_KEY, value),
    },
    {
      read: () => localStorage.getItem(OPTIONS_KEY),
      write: (value) => localStorage.setItem(OPTIONS_KEY, value),
    },
    {
      read: () => localStorage.getItem(PAUSED_KEY),
      write: (value) => localStorage.setItem(PAUSED_KEY, value),
    },
  )
  const read = readDecks(sources)
  // Every set here is the app's own copy of an example, so none waits to be checked.
  return { name: 'Browser preview', path: null, ...read, trusted: new Set(read.decks.map((deck) => deck.id)), store, newExamples: missing, staleExamples: [] }
}

/** Take an example set out of the preview. */
export function removeBrowserDeck(folder: string): void {
  setHidden([...hidden(), folder])
}

/** Put removed example sets back into the preview. */
export function restoreBrowserDecks(folders: readonly string[]): void {
  setHidden(hidden().filter((folder) => !folders.includes(folder)))
}
