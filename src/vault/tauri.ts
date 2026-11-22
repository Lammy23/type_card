import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open, save } from '@tauri-apps/plugin-dialog'
import Database from '@tauri-apps/plugin-sql'
import { SqliteStore } from '../storage/sqlite.ts'
import type { Store } from '../storage/store.ts'
import { exampleFiles, type ExampleFile } from './examples.ts'
import { kitFiles } from './kit-files.ts'
import { hasKit, syncKit, type KitIO } from './kit.ts'
import type { SetSource } from '../core/sets/set-edit.ts'
import { offerPending, setOfferPending, starterPlan, STARTER_FOLDER, type PendingStore } from './starter.ts'
import { deckSignature, readDecks, setFileName, SET_FILE_EXTENSION, type Vault } from './vault.ts'

/** What the shell's `vault_open` command sends back. */
interface VaultContents {
  path: string
  name: string
  database: string
  decks: { folder: string; path: string; deckJson: string; itemsJson: string | null }[]
  problems: string[]
}

/**
 * Open a folder as a vault: read its sets and its progress. Given the store
 * of a vault that is already open, the sets are read again and the progress
 * is left as it is, which is what happens when files change on disk.
 */
export async function openVault(path: string, reuse?: Store): Promise<Vault> {
  const contents = await invoke<VaultContents>('vault_open', { path })
  const { decks, problems, folders } = readDecks(
    contents.decks.map((deck) => ({
      folder: deck.folder,
      deckJson: deck.deckJson,
      itemsJson: deck.itemsJson,
      asset: (relative) => convertFileSrc(`${deck.path}/${relative}`),
    })),
  )
  const store = reuse ?? (await SqliteStore.open(await Database.load(`sqlite:${escapeForUrl(contents.database)}`)))
  const sources = Object.fromEntries(
    decks.flatMap((deck) => {
      const file = contents.decks.find((candidate) => candidate.folder === folders[deck.id])
      return file ? [[deck.id, { deckJson: file.deckJson, itemsJson: file.itemsJson }] as const] : []
    }),
  )
  const vault: Vault = { name: contents.name, path: contents.path, decks, problems: [...contents.problems, ...problems], store, folders, sources }
  Object.assign(vault, await exampleSets(contents.decks, decks, folders))
  vault.agentKit = await refreshKit(contents.path, vault.problems)
  // A vault opened for the first time is taken to know the examples it holds.
  if (examplesSeen(contents.path) === null) markExamplesSeen(contents.path, contents.decks.map((deck) => deck.folder))
  vault.newExamples = await newExamples(vault, contents.decks.map((deck) => deck.folder))
  if (offerPending(pendingStore, contents.path)) {
    // Nothing left to offer, such as after the sets were added by hand: the offer is over.
    if (vault.newExamples.length === 0) setOfferPending(pendingStore, contents.path, false)
    else vault.starterOffer = true
  }
  vault.staleExamples = await staleExamples(contents.path, contents.decks)
  return vault
}

const STARTER_KEY = 'typecard.starter.pending'
const pendingStore: PendingStore = {
  read: () => readRecord<boolean>(STARTER_KEY),
  write: (all) => localStorage.setItem(STARTER_KEY, JSON.stringify(all)),
}

/**
 * Make a new vault folder. It starts without sets: the example sets are
 * offered as the starter package when it opens. Returns its path.
 */
export async function createVault(parent: string, name: string): Promise<string> {
  const vault = await invoke<string>('vault_create', { parent, name })
  // Marked as seen so the sets are not also pushed forward one by one.
  markExamplesSeen(vault, exampleFolders())
  setOfferPending(pendingStore, vault, true)
  await syncKit(kitIO(vault), kitFiles())
  return vault
}

/**
 * Write a set's files as edited in the app. Each is written whole and then
 * moved into place, so nothing ever reads half of one. A file left as null
 * or the same as before is not touched.
 */
export async function saveSet(vault: string, folder: string, before: SetSource, after: SetSource): Promise<void> {
  const write = (name: string, text: string) =>
    invoke('vault_write_file', { vault, relative: `${folder}/${name}`, contents: Array.from(new TextEncoder().encode(text)) })
  if (after.itemsJson !== null && after.itemsJson !== before.itemsJson) await write('items.json', after.itemsJson)
  if (after.deckJson !== before.deckJson) await write('deck.json', after.deckJson)
}

const PICTURE_KINDS = ['svg', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']

/**
 * Ask for a picture and copy it into a set's `img` folder. Returns its path
 * inside the set, such as `img/ontario.png`, or null if none was chosen.
 */
export async function importPicture(vault: string, folder: string): Promise<string | null> {
  const picked = await open({ multiple: false, title: 'Choose a picture', filters: [{ name: 'Pictures', extensions: PICTURE_KINDS }] })
  if (typeof picked !== 'string') return null
  // The name is kept, made safe for a path: lower case, and nothing but letters, digits, dots and hyphens.
  const name = (picked.split(/[\\/]/).pop() ?? 'picture').toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '')
  const relative = `img/${name || 'picture'}`
  await invoke('vault_import_file', { vault, source: picked, relative: `${folder}/${relative}` })
  return relative
}

/** Text files in a vault, read and written through the shell. */
function kitIO(vault: string): KitIO {
  return {
    read: (relative) => invoke<string | null>('vault_read_text', { vault, relative }),
    write: (relative, text) => invoke('vault_write_file', { vault, relative, contents: Array.from(new TextEncoder().encode(text)) }),
  }
}

/**
 * Bring the agent files of a vault that has them up to date with this
 * version of the app. A vault that was never given them is left without:
 * they are offered, not imposed.
 */
async function refreshKit(vault: string, problems: string[]): Promise<'present' | 'absent'> {
  try {
    const io = kitIO(vault)
    if (!(await hasKit(io))) return 'absent'
    await syncKit(io, kitFiles())
    return 'present'
  } catch (error) {
    problems.push(`The files for agents could not be brought up to date: ${error instanceof Error ? error.message : String(error)}`)
    return 'present'
  }
}

/** Write the agent files into a vault that does not have them. */
export async function addAgentKit(vault: string): Promise<void> {
  await syncKit(kitIO(vault), kitFiles())
}

const KIT_DECLINED_KEY = 'typecard.kit.declined'

/** Whether the agent files were offered for this vault and turned down. They can still be added from Settings. */
export function agentKitDeclined(vault: string): boolean {
  return readRecord<boolean>(KIT_DECLINED_KEY)[vault] === true
}

export function declineAgentKit(vault: string): void {
  const all = readRecord<boolean>(KIT_DECLINED_KEY)
  all[vault] = true
  localStorage.setItem(KIT_DECLINED_KEY, JSON.stringify(all))
}

/** Be told when the open vault's sets change on disk. Returns a way to stop being told. */
export function onVaultChanged(callback: () => void): Promise<() => void> {
  return listen('vault-changed', () => callback())
}

/**
 * Which of the vault's sets are the app's own examples. `trusted` are those
 * whose files match the app's copy exactly, which need no checking by the
 * person. `examples` also has the ones whose files differ: an older copy, or
 * one that has been edited in the vault.
 */
async function exampleSets(
  files: VaultContents['decks'],
  decks: Vault['decks'],
  folders: Record<string, string>,
): Promise<{ trusted: Set<string>; examples: Set<string> }> {
  const trusted = new Set<string>()
  const examples = new Set<string>()
  for (const deck of decks) {
    const folder = folders[deck.id]
    const mine = files.find((candidate) => candidate.folder === folder)
    if (!mine || !exampleFolders().includes(folder)) continue
    const shipped = await shippedExample(folder)
    if (!shipped) continue
    try {
      if ((JSON.parse(shipped.deckJson) as { id?: unknown }).id !== deck.id) continue
    } catch {
      continue
    }
    examples.add(deck.id)
    if (deckSignature(mine.deckJson, mine.itemsJson) === deckSignature(shipped.deckJson, shipped.itemsJson)) trusted.add(deck.id)
  }
  return { trusted, examples }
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
  /** Not offered before: it came with a newer version of the app than the vault was made with. */
  fresh: boolean
}

/** An example set in this vault that the app has a newer copy of. */
export interface StaleExample {
  folder: string
  name: string
}

const SEEN_KEY = 'typecard.examples.seen'
const KEPT_KEY = 'typecard.examples.kept'
export const exampleFolders = () => [...new Set(exampleFiles().map((file) => file.path.split('/')[0]))]

function readRecord<T>(key: string): Record<string, T> {
  try {
    const all = JSON.parse(localStorage.getItem(key) ?? '{}') as unknown
    return all && typeof all === 'object' && !Array.isArray(all) ? (all as Record<string, T>) : {}
  } catch {
    return {}
  }
}

function examplesSeen(vault: string): string[] | null {
  const all = readRecord<string[]>(SEEN_KEY)
  return Array.isArray(all[vault]) ? all[vault] : null
}

function markExamplesSeen(vault: string, folders: readonly string[]): void {
  const all = readRecord<string[]>(SEEN_KEY)
  all[vault] = [...new Set([...(all[vault] ?? []), ...folders])]
  localStorage.setItem(SEEN_KEY, JSON.stringify(all))
}

/** The app's own copy of an example set's two JSON files. */
export async function shippedExample(folder: string): Promise<{ deckJson: string; itemsJson: string | null } | null> {
  const read = async (path: string) => {
    const file = exampleFiles().find((candidate) => candidate.path === path)
    if (!file) return null
    const response = await fetch(file.url)
    return response.ok ? response.text() : null
  }
  const deckJson = await read(`${folder}/deck.json`)
  return deckJson === null ? null : { deckJson, itemsJson: await read(`${folder}/items.json`) }
}

/**
 * Every example set the app has that this vault does not. Ones turned down
 * before are still listed, so they can be added at any time, but are not
 * `fresh` and so are not pushed forward again.
 */
export async function newExamples(vault: Vault, folders: readonly string[]): Promise<NewExample[]> {
  if (vault.path === null) return []
  const seen = new Set(examplesSeen(vault.path) ?? [])
  const found: NewExample[] = []
  for (const folder of exampleFolders()) {
    if (folders.includes(folder)) continue
    const shipped = await shippedExample(folder)
    if (!shipped) continue
    try {
      const deck = JSON.parse(shipped.deckJson) as { id?: unknown; name?: unknown }
      if (vault.decks.some((other) => other.id === deck.id)) continue
      found.push({ folder, name: typeof deck.name === 'string' ? deck.name : folder, fresh: !seen.has(folder) })
    } catch {
      // An example that cannot be read is not worth offering.
    }
  }
  return found
}

/**
 * Example sets in the vault whose files differ from the app's copy: they were
 * added by an older version and have since been fixed or grown. One the
 * person chose to keep as it is stays quiet until the app's copy changes again.
 */
async function staleExamples(vault: string, decks: VaultContents['decks']): Promise<StaleExample[]> {
  const kept = readRecord<Record<string, string>>(KEPT_KEY)[vault] ?? {}
  const found: StaleExample[] = []
  for (const deck of decks) {
    if (!exampleFolders().includes(deck.folder)) continue
    const shipped = await shippedExample(deck.folder)
    if (!shipped) continue
    const theirs = deckSignature(shipped.deckJson, shipped.itemsJson)
    if (deckSignature(deck.deckJson, deck.itemsJson) === theirs || kept[deck.folder] === theirs) continue
    let name = deck.folder
    try {
      const parsed = JSON.parse(shipped.deckJson) as { name?: unknown }
      if (typeof parsed.name === 'string') name = parsed.name
    } catch {
      // The folder name will do.
    }
    found.push({ folder: deck.folder, name })
  }
  return found
}

/** Copy these example sets into the vault. Sets already there are left alone. */
export async function addExamples(vault: string, examples: readonly { folder: string }[]): Promise<void> {
  const folders = examples.map((example) => example.folder)
  await copyExamples(vault, exampleFiles().filter((file) => folders.includes(file.path.split('/')[0])))
  markExamplesSeen(vault, folders)
}

/**
 * Accept the starter package: copy the example sets the vault lacks. Returns
 * the folders on disk that make up the package, to be put under `starter sets`.
 */
export async function installStarter(vault: string, presentFolders: readonly string[]): Promise<string[]> {
  const folders = exampleFolders()
  const { copy } = starterPlan(folders, presentFolders)
  await copyExamples(vault, exampleFiles().filter((file) => copy.includes(file.path.split('/')[0])))
  markExamplesSeen(vault, folders)
  return folders
}

/** The offer has been answered, one way or the other. It is not made again. */
export function closeStarterOffer(vault: string): void {
  setOfferPending(pendingStore, vault, false)
}

export { STARTER_FOLDER }

/** Remember that these were offered and turned down. They can still be added by hand. */
export function declineExamples(vault: string, examples: readonly { folder: string }[]): void {
  markExamplesSeen(vault, examples.map((example) => example.folder))
}

/**
 * Replace these sets' folders with the app's copy. The old folder goes to the
 * Recycle Bin, so anything changed in it can be got back. Progress is kept:
 * it belongs to the set's id and items, not to its files.
 */
export async function updateExamples(vault: string, examples: readonly StaleExample[]): Promise<void> {
  for (const example of examples) {
    await invoke('vault_remove_deck', { vault, folder: example.folder })
    await copyExamples(vault, exampleFiles().filter((file) => file.path.split('/')[0] === example.folder))
  }
}

/** Keep these sets as they are. The offer comes back only if the app's copy changes again. */
export async function keepExamples(vault: string, examples: readonly StaleExample[]): Promise<void> {
  const all = readRecord<Record<string, string>>(KEPT_KEY)
  const mine = all[vault] ?? {}
  for (const example of examples) {
    const shipped = await shippedExample(example.folder)
    if (shipped) mine[example.folder] = deckSignature(shipped.deckJson, shipped.itemsJson)
  }
  all[vault] = mine
  localStorage.setItem(KEPT_KEY, JSON.stringify(all))
}

/**
 * Move a set's folder to the Recycle Bin. An example set is then listed with
 * the others the vault does not have, ready to be added again.
 */
export async function removeDeck(vault: string, folder: string): Promise<void> {
  await invoke('vault_remove_deck', { vault, folder })
}

/** One set in a shared file, read before anything is written. */
export interface SharedSet {
  id: string
  name: string
  /** The folder on disk it is unpacked into, unless one of that name is taken. */
  folder: string
}

/** What a shared file holds: one set, or a sidebar folder of them under its name. */
export interface SharedFile {
  /** The name of the sidebar folder it was shared from. Null for a single set, and for every file made before folders could be shared. */
  group: string | null
  sets: SharedSet[]
}

/**
 * Save sets as one file, to send to someone else: one set, or a sidebar
 * folder's sets with the folder's name. `folders` are their folders on disk.
 * Their progress stays here.
 */
export async function exportSets(vault: string, folders: readonly string[], group: string | null, target: string): Promise<void> {
  await invoke('set_export', { vault, folders, group, target })
}

/** Which sets a shared file holds. */
export function inspectSetFile(source: string): Promise<SharedFile> {
  return invoke<SharedFile>('set_inspect', { source })
}

/**
 * Unpack every set in a shared file into the vault. `replace` maps the id of
 * a set the vault already has to its folder on disk, which the new copy
 * takes. Says which folder each set went into.
 */
export function importSetFile(vault: string, source: string, replace: Record<string, string>): Promise<{ id: string; folder: string }[]> {
  return invoke<{ id: string; folder: string }[]>('set_import', { vault, source, replace })
}

/** Ask where to save a set or a folder of sets, with the system's own dialog. Null if it was cancelled. */
export async function pickSetFileToSave(name: string, title = 'Export set'): Promise<string | null> {
  const picked = await save({ title, defaultPath: setFileName(name), filters: [{ name: 'Type Card set', extensions: [SET_FILE_EXTENSION] }] })
  return picked ?? null
}

/** Ask for a set file to import. Null if it was cancelled. */
export async function pickSetFileToOpen(): Promise<string | null> {
  const picked = await open({ title: 'Import a set', multiple: false, directory: false, filters: [{ name: 'Type Card set', extensions: [SET_FILE_EXTENSION, 'zip'] }] })
  return typeof picked === 'string' ? picked : null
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

/** The Node that comes with the app, for chat apps to start a vault's MCP server with. Null where it has none. */
export function bundledNode(): Promise<string | null> {
  return invoke<string | null>('bundled_node')
}

/** The SQL plugin reads the path as a URL, so the characters a URL treats specially are escaped. */
function escapeForUrl(path: string): string {
  return path.replace(/[%?#]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
}
