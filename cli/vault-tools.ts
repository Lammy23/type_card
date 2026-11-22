import { existsSync, mkdirSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { checkSet, describeReports, tally, type SetFiles, type SetReport } from '../src/core/sets/check.ts'
import { dayOf } from '../src/core/study/day.ts'
import { isPathInsideSet, parseDeck } from '../src/core/sets/deck.ts'
import { Memory } from '../src/core/study/memory.ts'
import { mixupsOf } from '../src/core/study/mixups.ts'
import { formatReference } from '../src/core/format/reference.ts'
import { createScheduler } from '../src/core/study/scheduler.ts'
import { MASTERED_INTERVAL, statusOf } from '../src/core/study/today.ts'
import type { Attempt, Deck } from '../src/core/sets/types.ts'
import { deckJsonText, itemsJsonText } from '../src/core/sets/write.ts'
import { ToolError, type Tool, type ToolResult } from '../src/mcp/protocol.ts'
import { folderFiles, setFolders } from './files.ts'

/**
 * What an agent can do with a vault through the MCP server. Everything about
 * sets goes through the app's own loader and checker, so a set written here
 * is one the app will open. Progress is read and never written: only typing
 * changes the schedule.
 */

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const json = (data: Json): ToolResult => ({ text: JSON.stringify(data, null, 2), data })
const NO_ARGS = { type: 'object', additionalProperties: false }
const SET_ARG = { type: 'string', description: 'The set\'s folder name or its id, as list_sets gives them.' }

export const INSTRUCTIONS = `Type Card is a desktop app for spaced repetition where every answer is typed. A person keeps their sets (what Anki calls decks) and their progress in one folder, called a vault. This server works on one vault.

To make or change a set: call get_format first, then write_set. write_set only writes a set that passes the app's own checker, and says what is wrong with one that does not, so fix what it reports and call it again. A set you write is not studied at once: the app shows it to the person as a table to read and approve. Say that the set is ready to be checked, and say where its facts came from and what you could not verify.

progress and mixups say what the person has learned, what is due and which answers they confuse. Use them for requests like "make a set from what I keep mixing up". Nothing here can change the person's progress.`

/** One set of the vault as it loads, or the reason it does not. */
interface Loaded {
  folder: string
  deck: Deck | null
  problem: string | null
}

export function vaultTools(vault: string): Tool[] {
  const load = (folder: string): Loaded => {
    try {
      const files = folderFiles(join(vault, folder))
      const deckText = files.text('deck.json')
      if (deckText === null) return { folder, deck: null, problem: 'there is no deck.json' }
      const itemsText = files.text('items.json')
      return { folder, deck: parseDeck(JSON.parse(deckText), itemsText === null ? undefined : JSON.parse(itemsText)), problem: null }
    } catch (error) {
      return { folder, deck: null, problem: error instanceof Error ? error.message : String(error) }
    }
  }
  const all = () => setFolders(vault).map(load)
  /** The set a caller means, by folder name or by id. */
  const find = (name: unknown): Loaded => {
    if (typeof name !== 'string' || name.trim() === '') throw new ToolError('Give "set": the folder name or id of a set. list_sets shows them.')
    const sets = all()
    const found = sets.find((set) => set.folder === name) ?? sets.find((set) => set.deck?.id === name)
    if (!found) throw new ToolError(`There is no set "${name}" in this vault. The sets are: ${sets.map((set) => set.folder).join(', ') || 'none yet'}.`)
    return found
  }

  return [
    {
      name: 'get_format',
      title: 'Set format',
      description:
        'The Type Card set format in full: every field of deck.json and items.json, the kinds of prompt, sets of records, how answers are judged and what the checker looks for. Call this before write_set.',
      inputSchema: NO_ARGS,
      readOnly: true,
      run: () => ({ text: formatReference() }),
    },
    {
      name: 'list_sets',
      title: 'List sets',
      description: 'Every set in the vault: its folder, id, name, how many items it has and, where the person has studied, how much of it is learned and due.',
      inputSchema: NO_ARGS,
      readOnly: true,
      run: async () => {
        const sets = all()
        const progress = await readProgress(vault, sets)
        return json({
          vault,
          sets: sets.map((set) => ({
            folder: set.folder,
            ...(set.deck ? describe(set.deck) : { problem: set.problem }),
            ...(set.deck && progress ? { progress: summary(set.deck, progress) } : {}),
          })),
          ...(progress ? {} : { note: 'No progress has been recorded in this vault yet.' }),
        })
      },
    },
    {
      name: 'read_set',
      title: 'Read a set',
      description: 'A set\'s files as they are written: deck.json and items.json as text, and the paths of its pictures and other files.',
      inputSchema: { type: 'object', properties: { set: SET_ARG }, required: ['set'], additionalProperties: false },
      readOnly: true,
      run: (args) => {
        const { folder } = find(args.set)
        const files = folderFiles(join(vault, folder))
        return json({
          folder,
          'deck.json': files.text('deck.json'),
          'items.json': files.text('items.json'),
          files: listFiles(join(vault, folder)).filter((path) => path !== 'deck.json' && path !== 'items.json'),
        })
      },
    },
    {
      name: 'check_set',
      title: 'Check a set',
      description:
        'Run the app\'s checker over a set in the vault. An error means the app cannot use the set. A warning is probably a mistake. A note is a fact about the set with nothing to fix.',
      inputSchema: { type: 'object', properties: { set: SET_ARG }, required: ['set'], additionalProperties: false },
      readOnly: true,
      run: (args) => {
        const { folder } = find(args.set)
        const report = checkSet(folder, folderFiles(join(vault, folder)))
        return { text: describeReports([report]), data: { ...report }, failed: tally([report]).error > 0 }
      },
    },
    {
      name: 'write_set',
      title: 'Write a set',
      description:
        'Write a set into the vault, new or in place of the one in that folder. It is checked first and written only if the app can use it: if not, nothing is written and the reply says what to fix. Give deck as the contents of deck.json and items as the list for items.json (items, or records when deck has "cards"). Pictures can be given as SVG text in files.',
      inputSchema: {
        type: 'object',
        properties: {
          folder: { type: 'string', description: 'The set\'s folder: lower-case words joined by hyphens, such as noble-gases. Use the same for deck.id.' },
          deck: { type: 'object', description: 'The contents of deck.json: id, name, description, source and the rest. See get_format.' },
          items: { type: 'array', items: { type: 'object' }, description: 'The contents of items.json. Leave out only when deck has "generate".' },
          files: {
            type: 'array',
            description: 'SVG pictures to write beside them, for image prompts. Each <svg> needs width, height and viewBox.',
            items: {
              type: 'object',
              properties: { path: { type: 'string', description: 'Path inside the set\'s folder, such as img/triangle.svg.' }, text: { type: 'string', description: 'The SVG source.' } },
              required: ['path', 'text'],
              additionalProperties: false,
            },
          },
        },
        required: ['folder', 'deck'],
        additionalProperties: false,
      },
      readOnly: false,
      run: (args) => writeSet(vault, args, all()),
    },
    {
      name: 'progress',
      title: 'Progress',
      description:
        'What the person has learned. With no set: a line for each set (learned, mastered, due today, new). With a set: each of its items too, with its chance of recall today and when it is next due.',
      inputSchema: { type: 'object', properties: { set: { ...SET_ARG, description: `${SET_ARG.description} Leave out for every set.` } }, additionalProperties: false },
      readOnly: true,
      run: async (args) => {
        const sets = args.set === undefined ? all() : [find(args.set)]
        const progress = await readProgress(vault, all())
        if (!progress) return json({ note: 'No progress has been recorded in this vault yet.', sets: sets.map((set) => ({ folder: set.folder, ...(set.deck ? describe(set.deck) : { problem: set.problem }) })) })
        return json({
          today: new Date().toISOString().slice(0, 10),
          sets: sets.flatMap((set): Json[] => {
            if (!set.deck) return [{ folder: set.folder, problem: set.problem }]
            const deck = set.deck
            return [
              {
                folder: set.folder,
                id: deck.id,
                name: deck.name,
                ...summary(deck, progress),
                ...(args.set === undefined
                  ? {}
                  : {
                      items: deck.items.map((item) => {
                        const card = progress.memory.get(deck.id, item.id)?.card
                        if (!card) return { id: item.id, answer: item.answers[0], state: 'new' }
                        return {
                          id: item.id,
                          answer: item.answers[0],
                          state: card.interval > MASTERED_INTERVAL ? 'mastered' : 'learned',
                          recallToday: Math.round(progress.memory.retrievability(card, progress.day) * 100) / 100,
                          dueInDays: card.due - progress.day,
                          intervalDays: card.interval,
                        }
                      }),
                    }),
              },
            ]
          }),
        })
      },
    },
    {
      name: 'mixups',
      title: 'Mix-ups',
      description:
        'The pairs of items the person confuses: one item\'s answer typed when the other was shown, how often each way, and how long ago. Worst first. With no set, every set that has any.',
      inputSchema: { type: 'object', properties: { set: { ...SET_ARG, description: `${SET_ARG.description} Leave out for every set.` } }, additionalProperties: false },
      readOnly: true,
      run: async (args) => {
        const sets = args.set === undefined ? all() : [find(args.set)]
        const progress = await readProgress(vault, all())
        const found = sets.flatMap((set) => {
          if (!set.deck || !progress) return []
          const deck = set.deck
          const pairs = mixupsOf(progress.attempts, deck).map((pair) => ({
            a: { id: pair.a.id, answer: pair.a.answers[0] },
            b: { id: pair.b.id, answer: pair.b.answers[0] },
            times: pair.total,
            aAnsweredAsB: pair.aAsB,
            bAnsweredAsA: pair.bAsA,
            daysAgo: progress.day - pair.lastDay,
          }))
          return pairs.length > 0 || args.set !== undefined ? [{ folder: set.folder, id: deck.id, name: deck.name, pairs }] : []
        })
        return json({ sets: found, ...(found.every((set) => set.pairs.length === 0) ? { note: 'No mix-ups have been recorded.' } : {}) })
      },
    },
  ]
}

function describe(deck: Deck): Json {
  return {
    id: deck.id,
    name: deck.name,
    description: deck.description,
    items: deck.items.length,
    ...(deck.records && deck.cards ? { records: deck.records.length, cards: deck.cards.map((card) => card.id) } : {}),
  }
}

/** Every file under a set's folder, as paths with forward slashes. */
function listFiles(folder: string, under = ''): string[] {
  return readdirSync(join(folder, under), { withFileTypes: true }).flatMap((entry) => {
    const path = under ? `${under}/${entry.name}` : entry.name
    return entry.isDirectory() ? listFiles(folder, path) : [path]
  })
}

// ---- progress ----------------------------------------------------------------

interface Progress {
  memory: Memory
  attempts: Attempt[]
  day: number
}

function summary(deck: Deck, progress: Progress): Json {
  const status = statusOf(deck, progress.memory, progress.day)
  return { learned: status.learned, mastered: status.mastered, dueToday: status.due.length, new: status.fresh.length }
}

/**
 * The vault's attempt log, replayed into where every item stands today. Null
 * when nothing has been studied. The log is opened for reading only, so it
 * can be read while the app has it open.
 */
async function readProgress(vault: string, sets: readonly Loaded[]): Promise<Progress | null> {
  const file = join(vault, '.typecard', 'progress.db')
  if (!existsSync(file)) return null
  let sqlite: typeof import('node:sqlite')
  try {
    sqlite = await import('node:sqlite')
  } catch {
    throw new ToolError('Reading progress needs Node 22.5 or later, which has SQLite built in. Sets can still be listed, read, checked and written.')
  }
  const db = new sqlite.DatabaseSync(file, { readOnly: true })
  let rows: Json[]
  try {
    rows = db.prepare('SELECT * FROM attempts ORDER BY id').all() as Json[]
  } catch {
    // A vault that was opened and never studied has the file and may not have the table yet.
    rows = []
  } finally {
    db.close()
  }
  const text = (value: unknown) => (typeof value === 'string' ? value : null)
  const number = (value: unknown) => (typeof value === 'number' ? value : typeof value === 'bigint' ? Number(value) : null)
  const attempts = rows.map(
    (row): Attempt => ({
      deckId: String(row.deck_id),
      itemId: String(row.item_id),
      ts: number(row.ts) ?? 0,
      day: number(row.day) ?? 0,
      mode: row.mode as Attempt['mode'],
      stage: row.stage as Attempt['stage'],
      outcome: row.outcome as Attempt['outcome'],
      rating: text(row.rating) as Attempt['rating'],
      typed: text(row.typed) ?? '',
      confusedWith: text(row.confused_with),
      firstKeyMs: number(row.first_key_ms),
      totalMs: number(row.total_ms) ?? 0,
      keystrokes: number(row.keystrokes) ?? 0,
      backspaces: number(row.backspaces) ?? 0,
      run: number(row.run),
    }),
  )
  const decks = sets.flatMap((set) => (set.deck ? [set.deck] : []))
  return { memory: Memory.replay(await createScheduler(), decks, attempts), attempts, day: dayOf(Date.now()) }
}

// ---- writing a set -------------------------------------------------------------

const FOLDER_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function writeSet(vault: string, args: Json, sets: readonly Loaded[]): ToolResult {
  const folder = args.folder
  if (typeof folder !== 'string' || !FOLDER_NAME.test(folder)) {
    throw new ToolError('"folder" must be lower-case words joined by hyphens, such as noble-gases.')
  }
  if (!isObject(args.deck)) throw new ToolError('"deck" must be an object: the contents of deck.json. Call get_format to see its fields.')
  const deck = args.deck
  if (args.items !== undefined && !Array.isArray(args.items)) throw new ToolError('"items" must be a list: the contents of items.json.')
  const extra = args.files === undefined ? [] : args.files
  if (!Array.isArray(extra)) throw new ToolError('"files" must be a list of { path, text }.')
  const pictures = new Map<string, string>()
  for (const file of extra) {
    if (!isObject(file) || typeof file.path !== 'string' || typeof file.text !== 'string') throw new ToolError('Each of "files" must be { path, text }.')
    if (!isPathInsideSet(file.path) || !file.path.toLowerCase().endsWith('.svg') || file.path === 'deck.json' || file.path === 'items.json') {
      throw new ToolError(`"${file.path}" cannot be written. Files given here are SVG pictures at a path inside the set's folder, such as img/name.svg.`)
    }
    pictures.set(file.path, file.text)
  }

  const target = join(vault, folder)
  const existing = sets.find((set) => set.folder === folder)
  // Progress is kept under the set's id. A new id in an old folder would strand everything learned there.
  if (existing?.deck && deck.id !== existing.deck.id) {
    throw new ToolError(
      `The set in ${folder} has the id "${existing.deck.id}", and progress is kept under it. Keep that id, or write the changed set to a new folder with a new id.`,
    )
  }
  const clash = sets.find((set) => set.folder !== folder && set.deck !== null && set.deck.id === deck.id)
  if (clash) throw new ToolError(`The id "${String(deck.id)}" is already the id of the set in ${clash.folder}. Every set in a vault needs its own.`)

  // Check the set as it would be on disk: the new files laid over what the folder holds already.
  const deckText = deckJsonText(deck)
  const itemsText = args.items === undefined ? null : itemsJsonText(args.items)
  const onDisk: SetFiles | null = existsSync(target) && statSync(target).isDirectory() ? folderFiles(target) : null
  const encoder = new TextEncoder()
  const fresh = (path: string): string | null | undefined => (path === 'deck.json' ? deckText : path === 'items.json' ? itemsText : pictures.get(path))
  const files: SetFiles = {
    text: (path) => {
      const mine = fresh(path)
      return mine !== undefined ? mine : (onDisk?.text(path) ?? null)
    },
    bytes: (path) => {
      const mine = fresh(path)
      if (mine !== undefined) return mine === null ? null : encoder.encode(mine)
      return onDisk?.bytes(path) ?? null
    },
  }
  const report: SetReport = checkSet(folder, files)
  const totals = tally([report])
  if (totals.error > 0) {
    return { text: `Nothing was written. Fix what is reported and call write_set again.\n\n${describeReports([report])}`, data: { written: false, ...report }, failed: true }
  }

  // Each file is written whole under another name and then moved into place, so the app never reads half of one.
  const write = (relative: string, text: string) => {
    const path = join(target, relative)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(`${path}.tmp`, text)
    renameSync(`${path}.tmp`, path)
  }
  for (const [path, text] of pictures) write(path, text)
  if (itemsText !== null) write('items.json', itemsText)
  write('deck.json', deckText)

  const written = ['deck.json', ...(itemsText !== null ? ['items.json'] : []), ...pictures.keys()]
  return {
    text: `Wrote ${folder} (${written.join(', ')}). ${existing ? 'The app marks what changed, and those items wait to be checked.' : 'It now waits in the app for the person to read and approve.'}\n\n${describeReports([report])}`,
    data: { written: true, files: written, ...report },
  }
}
