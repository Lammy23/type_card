import { MemoryStore } from '../storage/memory.ts'
import { exampleFiles } from './examples.ts'
import { readDecks, type DeckSource, type Vault } from './vault.ts'

const PROGRESS_KEY = 'typecard.preview.attempts'

/**
 * The stand-in vault for an ordinary browser tab, where there is no folder to
 * open: the example sets, with progress kept in this browser's storage.
 */
export async function openBrowserVault(): Promise<Vault> {
  const files = exampleFiles()
  const urlOf = new Map(files.map((file) => [file.path, file.url]))
  const text = async (path: string) => {
    const url = urlOf.get(path)
    return url === undefined ? null : (await fetch(url)).text()
  }

  const folders = files.filter((file) => /^[^/]+\/deck\.json$/.test(file.path)).map((file) => file.path.split('/')[0])
  const sources: DeckSource[] = []
  for (const folder of folders.sort()) {
    sources.push({
      folder,
      deckJson: (await text(`${folder}/deck.json`)) ?? '',
      itemsJson: await text(`${folder}/items.json`),
      asset: (relative) => urlOf.get(`${folder}/${relative}`),
    })
  }

  const store = new MemoryStore({
    read: () => localStorage.getItem(PROGRESS_KEY),
    write: (value) => localStorage.setItem(PROGRESS_KEY, value),
  })
  return { name: 'Browser preview', path: null, ...readDecks(sources), store }
}
