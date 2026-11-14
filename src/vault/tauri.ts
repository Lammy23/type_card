import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import Database from '@tauri-apps/plugin-sql'
import { SqliteStore } from '../storage/sqlite.ts'
import { exampleFiles, type ExampleFile } from './examples.ts'
import { readDecks, type Vault } from './vault.ts'

/** What the shell's `vault_open` command sends back. */
interface VaultContents {
  path: string
  name: string
  database: string
  decks: { folder: string; path: string; deckJson: string; itemsJson: string | null }[]
  problems: string[]
}

/** Open a folder as a vault: read its sets and its progress. */
export async function openVault(path: string): Promise<Vault> {
  const contents = await invoke<VaultContents>('vault_open', { path })
  const { decks, problems } = readDecks(
    contents.decks.map((deck) => ({
      folder: deck.folder,
      deckJson: deck.deckJson,
      itemsJson: deck.itemsJson,
      asset: (relative) => convertFileSrc(`${deck.path}/${relative}`),
    })),
  )
  const store = await SqliteStore.open(await Database.load(`sqlite:${escapeForUrl(contents.database)}`))
  const vault: Vault = { name: contents.name, path: contents.path, decks, problems: [...contents.problems, ...problems], store }
  // A vault opened for the first time is taken to know the examples it holds.
  if (examplesSeen(contents.path) === null) markExamplesSeen(contents.path, contents.decks.map((deck) => deck.folder))
  vault.newExamples = await newExamples(vault, contents.decks.map((deck) => deck.folder))
  return vault
}

/** Make a new vault folder and put the example sets in it. Returns its path. */
export async function createVault(parent: string, name: string): Promise<string> {
  const vault = await invoke<string>('vault_create', { parent, name })
  await copyExamples(vault, exampleFiles())
  markExamplesSeen(vault, exampleFolders())
  return vault
}

/**
 * Copy example files into a vault, byte for byte. A set can hold pictures
 * and a 3D scene, which reading as text would spoil.
 */
async function copyExamples(vault: string, files: readonly ExampleFile[]): Promise<void> {
  for (const file of files) {
    const response = await fetch(file.url)
    if (!response.ok) throw new Error(`could not read the example file ${file.path}`)
    const contents = Array.from(new Uint8Array(await response.arrayBuffer()))
    await invoke('vault_write_file', { vault, relative: file.path, contents })
  }
}

/** An example set this vault does not have yet. */
export interface NewExample {
  folder: string
  name: string
}

const SEEN_KEY = 'typecard.examples.seen'
const exampleFolders = () => [...new Set(exampleFiles().map((file) => file.path.split('/')[0]))]

function examplesSeen(vault: string): string[] | null {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, string[]>
    return Array.isArray(all[vault]) ? all[vault] : null
  } catch {
    return null
  }
}

function markExamplesSeen(vault: string, folders: readonly string[]): void {
  let all: Record<string, string[]> = {}
  try {
    all = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, string[]>
  } catch {
    // Start again from nothing.
  }
  all[vault] = [...new Set([...(all[vault] ?? []), ...folders])]
  localStorage.setItem(SEEN_KEY, JSON.stringify(all))
}

/**
 * Example sets that came with a newer version of the app than the vault was
 * made with. A set the person has turned down, or once had and removed, is
 * not offered again.
 */
export async function newExamples(vault: Vault, folders: readonly string[]): Promise<NewExample[]> {
  if (vault.path === null) return []
  const seen = new Set(examplesSeen(vault.path) ?? [])
  const found: NewExample[] = []
  for (const folder of exampleFolders()) {
    if (seen.has(folder) || folders.includes(folder)) continue
    const file = exampleFiles().find((candidate) => candidate.path === `${folder}/deck.json`)
    if (!file) continue
    try {
      const deck = (await (await fetch(file.url)).json()) as { id?: unknown; name?: unknown }
      if (vault.decks.some((other) => other.id === deck.id)) continue
      found.push({ folder, name: typeof deck.name === 'string' ? deck.name : folder })
    } catch {
      // An example that cannot be read is not worth offering.
    }
  }
  return found
}

/** Copy these example sets into the vault. Sets already there are left alone. */
export async function addExamples(vault: string, examples: readonly NewExample[]): Promise<void> {
  const folders = examples.map((example) => example.folder)
  await copyExamples(vault, exampleFiles().filter((file) => folders.includes(file.path.split('/')[0])))
  markExamplesSeen(vault, folders)
}

/** Remember that these were offered and turned down. */
export function declineExamples(vault: string, examples: readonly NewExample[]): void {
  markExamplesSeen(vault, examples.map((example) => example.folder))
}

/** Ask for a folder with the system's own dialog. Null if it was cancelled. */
export async function pickFolder(title: string, startIn?: string): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false, title, defaultPath: startIn })
  return typeof picked === 'string' ? picked : null
}

/** The folder offered as the place for a new vault: Documents. */
export function defaultVaultParent(): Promise<string | null> {
  return invoke<string | null>('default_vault_parent')
}

/** The SQL plugin reads the path as a URL, so the characters a URL treats specially are escaped. */
function escapeForUrl(path: string): string {
  return path.replace(/[%?#]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
}
