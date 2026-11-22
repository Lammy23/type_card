import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { dayOf } from './core/study/day.ts'
import type { Attempt } from './core/sets/types.ts'
import { SqliteStore, type SqlDriver } from './storage/sqlite.ts'

/**
 * The MCP server as an agent meets it: the real command, started on a vault
 * and spoken to over standard input, one JSON-RPC message to a line.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const vault = mkdtempSync(join(tmpdir(), 'typecard-mcp-'))
cpSync(join(root, 'decks', 'elements'), join(vault, 'elements'), { recursive: true })
cpSync(join(root, 'decks', 'canada'), join(vault, 'canada'), { recursive: true })
afterAll(() => rmSync(vault, { recursive: true, force: true }))

interface Reply {
  id: number
  result?: { content: { text: string }[]; structuredContent?: Record<string, unknown>; isError: boolean; [key: string]: unknown }
  error?: { code: number; message: string }
}

/** Start the server, send it requests and collect the replies. Each request is a method and its params. */
function talk(...requests: [string, Record<string, unknown>?][]): Reply[] {
  const input = requests.map(([method, params], index) => JSON.stringify({ jsonrpc: '2.0', id: index + 1, method, ...(params ? { params } : {}) })).join('\n')
  const done = spawnSync(process.execPath, [join(root, 'cli', 'typecard.ts'), 'mcp', vault], { input: `${input}\n`, encoding: 'utf8', cwd: root })
  expect(done.status).toBe(0)
  return done.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Reply)
}
const call = (name: string, args: Record<string, unknown> = {}) => talk(['tools/call', { name, arguments: args }])[0].result!
const gas = (id: string, name: string) => ({ id, answers: [name], prompt: { type: 'text', src: id } })
const GASES = { id: 'noble-gases', name: 'Noble gases', source: 'IUPAC periodic table, group 18.' }

describe('typecard mcp', () => {
  it('answers a handshake, lists its tools and exits when its input closes', () => {
    const [hello, list] = talk(['initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } }], ['tools/list'])
    expect(hello.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'typecard' } })
    expect((list.result as unknown as { tools: { name: string }[] }).tools.map((tool) => tool.name)).toEqual([
      'get_format',
      'list_sets',
      'read_set',
      'check_set',
      'write_set',
      'progress',
      'mixups',
    ])
  })

  it('gives the format, which is what a chat app cannot read from the vault', () => {
    expect(call('get_format').content[0].text).toContain('# The Type Card set format')
  })

  it('lists and reads the sets', () => {
    const sets = call('list_sets').structuredContent as { sets: { folder: string; items: number; records?: number }[] }
    expect(sets.sets.map((set) => [set.folder, set.items, set.records])).toEqual([['canada', 78, 13], ['elements', 8, undefined]])
    const read = call('read_set', { set: 'canada' }).structuredContent as Record<string, unknown>
    expect(read['items.json']).toContain('"capital":"Toronto"')
    expect(read.files).toContain('img/on-flag.png')
  })

  it('names the sets there are when asked for one that is not there', () => {
    const reply = call('read_set', { set: 'flags' })
    expect(reply.isError).toBe(true)
    expect(reply.content[0].text).toContain('The sets are: canada, elements')
  })

  it('writes a set that checks, one item to a line', () => {
    const reply = call('write_set', { folder: 'noble-gases', deck: GASES, items: [gas('He', 'helium'), gas('Ne', 'neon')] })
    expect(reply.isError).toBe(false)
    expect(reply.content[0].text).toContain('It now waits in the app for the person to read and approve')
    expect(readFileSync(join(vault, 'noble-gases', 'items.json'), 'utf8')).toBe(
      '[\n  {"id":"He","answers":["helium"],"prompt":{"type":"text","src":"He"}},\n  {"id":"Ne","answers":["neon"],"prompt":{"type":"text","src":"Ne"}}\n]\n',
    )
    expect(JSON.parse(readFileSync(join(vault, 'noble-gases', 'deck.json'), 'utf8'))).toEqual(GASES)
    expect(readdirSync(join(vault, 'noble-gases')).sort()).toEqual(['deck.json', 'items.json'])
  })

  it('writes nothing when the set does not check, and says what to fix', () => {
    const reply = call('write_set', { folder: 'halogens', deck: { id: 'halogens', name: 'Halogens' }, items: [{ id: 'F', answers: [], prompt: { type: 'text', src: 'F' } }] })
    expect(reply.isError).toBe(true)
    expect(reply.content[0].text).toContain('Nothing was written')
    expect(reply.content[0].text).toContain('"answers" must list at least one answer')
    expect(existsSync(join(vault, 'halogens'))).toBe(false)
  })

  it('writes pictures given as SVG, and refuses a set whose picture is missing', () => {
    const shape = { id: 'tri', answers: ['triangle'], prompt: { type: 'image', src: 'img/tri.svg' } }
    const deck = { id: 'shapes', name: 'Shapes', source: 'Drawn from their definitions.' }
    expect(call('write_set', { folder: 'shapes', deck, items: [shape] }).content[0].text).toContain('there is no file img/tri.svg')
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><path d="M50 10 90 90 10 90z"/></svg>'
    expect(call('write_set', { folder: 'shapes', deck, items: [shape], files: [{ path: 'img/tri.svg', text: svg }] }).isError).toBe(false)
    expect(readFileSync(join(vault, 'shapes', 'img', 'tri.svg'), 'utf8')).toBe(svg)
    expect(call('write_set', { folder: 'shapes', deck, items: [shape], files: [{ path: '../x.svg', text: svg }] }).isError).toBe(true)
  })

  it('will not change the id of a set that is there, nor take another set\'s id, nor a folder that is not a plain name', () => {
    expect(call('write_set', { folder: 'elements', deck: { ...GASES, id: 'other' }, items: [gas('He', 'helium')] }).content[0].text).toContain('progress is kept under it')
    expect(call('write_set', { folder: 'more-elements', deck: { ...GASES, id: 'elements' }, items: [gas('He', 'helium')] }).content[0].text).toContain('already the id of the set in elements')
    expect(call('write_set', { folder: '../outside', deck: GASES, items: [] }).isError).toBe(true)
    expect(call('write_set', { folder: 'Noble Gases', deck: GASES, items: [] }).isError).toBe(true)
  })

  it('checks a set in the vault', () => {
    const reply = call('check_set', { set: 'canada' })
    expect(reply.content[0].text).toContain('canada: Provinces and territories of Canada, 78 items from 13 records\n  ok')
    expect(reply.isError).toBe(false)
  })
})

describe('progress over MCP', () => {
  it('says so when nothing has been studied', () => {
    expect(call('progress').content[0].text).toContain('No progress has been recorded')
    expect(call('mixups').content[0].text).toContain('No mix-ups have been recorded')
  })

  it('reads what is learned, what is due and what is mixed up, and changes nothing', async () => {
    mkdirSync(join(vault, '.typecard'), { recursive: true })
    const file = join(vault, '.typecard', 'progress.db')
    const db = new DatabaseSync(file)
    const driver: SqlDriver = {
      execute: async (sql, params = []) => db.prepare(sql).run(...(params as SQLInputValue[])),
      select: async <T>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as SQLInputValue[])) as T[],
      close: async () => db.close(),
    }
    const store = await SqliteStore.open(driver)
    const now = Date.now()
    const today = dayOf(now)
    const attempt = (change: Partial<Attempt>): Attempt => ({
      deckId: 'elements', itemId: 'Au', ts: now, day: today, mode: 'review', stage: 'recall', outcome: 'clean', rating: 'good',
      typed: 'gold', confusedWith: null, firstKeyMs: 500, totalMs: 1500, keystrokes: 4, backspaces: 0, run: null, ...change,
    })
    // Gold learned ten days ago. Yesterday gold was typed when silver was shown.
    await store.append(attempt({ ts: now - 10 * 86_400_000, day: today - 10, mode: 'lesson' }))
    await store.append(attempt({ itemId: 'Ag', ts: now - 86_400_000, day: today - 1, outcome: 'confusion', rating: 'again', typed: 'gold', confusedWith: 'Au' }))
    await store.close()
    const before = readFileSync(file)

    const all = call('progress').structuredContent as { sets: { folder: string; learned: number; new: number }[] }
    expect(all.sets.find((set) => set.folder === 'elements')).toMatchObject({ learned: 2, new: 6 })
    expect(all.sets.find((set) => set.folder === 'canada')).toMatchObject({ learned: 0, new: 78 })

    const one = call('progress', { set: 'elements' }).structuredContent as { sets: { dueToday: number; items: { id: string; state: string; dueInDays?: number }[] }[] }
    const items = new Map(one.sets[0].items.map((item) => [item.id, item]))
    // How long the scheduler gives each is its own business. What matters here is that both were read.
    expect(items.get('Au')!.state).not.toBe('new')
    expect(typeof items.get('Au')!.dueInDays).toBe('number')
    expect(items.get('Ag')).toMatchObject({ state: 'learned' })
    expect(items.get('Fe')).toEqual({ id: 'Fe', answer: 'iron', state: 'new' })
    expect(one.sets[0].dueToday).toBe(one.sets[0].items.filter((item) => item.dueInDays !== undefined && item.dueInDays <= 0).length)

    const mixups = call('mixups', { set: 'elements' }).structuredContent as { sets: { pairs: Record<string, unknown>[] }[] }
    expect(mixups.sets[0].pairs).toEqual([{ a: { id: 'Au', answer: 'gold' }, b: { id: 'Ag', answer: 'silver' }, times: 1, aAnsweredAsB: 0, bAnsweredAsA: 1, daysAgo: 1 }])

    expect(readFileSync(file).equals(before)).toBe(true)
  })
})
