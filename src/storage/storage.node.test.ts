import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import type { Attempt } from '../core/sets/types.ts'
import { MemoryStore, type TextSlot } from './memory.ts'
import { SqliteStore, type SqlDriver } from './sqlite.ts'

/** Node's SQLite behind the same calls the Tauri SQL plugin offers. */
function nodeDriver(file: string): SqlDriver {
  const db = new DatabaseSync(file)
  return {
    async execute(sql, params = []) {
      return db.prepare(sql).run(...(params as SQLInputValue[]))
    },
    async select<T>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).all(...(params as SQLInputValue[])) as T[]
    },
    async close() {
      db.close()
    },
  }
}

function attempt(overrides: Partial<Attempt> = {}): Attempt {
  return {
    deckId: 'flags',
    itemId: 'jp',
    ts: 1_794_000_000_000,
    day: 20_771,
    mode: 'lesson',
    stage: 'recall',
    outcome: 'clean',
    rating: 'good',
    typed: 'japan',
    confusedWith: null,
    firstKeyMs: 812,
    totalMs: 2_250,
    keystrokes: 5,
    backspaces: 0,
    run: null,
    ...overrides,
  }
}

const log = [
  attempt({ stage: 'copy', rating: null, typed: 'Japan' }),
  attempt({ ts: 1_794_000_001_000, stage: 'cue', outcome: 'blank', rating: null, typed: '', firstKeyMs: null }),
  attempt({ ts: 1_794_000_002_000, outcome: 'confusion', rating: 'again', typed: "côte d'ivoire", confusedWith: 'ci' }),
  attempt({ ts: 1_794_000_003_000, itemId: 'fr', mode: 'pretest', rating: 'easy' }),
  attempt({ ts: 1_794_000_009_000, mode: 'speedrun', rating: null, run: 1_794_000_005_000 }),
]

describe('SqliteStore', () => {
  const dir = mkdtempSync(join(tmpdir(), 'typecard-store-'))
  const file = join(dir, 'progress.db')
  afterEach(() => rmSync(file, { force: true }))

  it('starts empty', async () => {
    const store = await SqliteStore.open(nodeDriver(file))
    expect(await store.load()).toEqual([])
    await store.close()
  })

  it('gives back exactly what was appended, in order', async () => {
    const store = await SqliteStore.open(nodeDriver(file))
    for (const entry of log) await store.append(entry)
    expect(await store.load()).toEqual(log)
    await store.close()
  })

  it('opens a log made before speedruns and gives it somewhere to keep the run', async () => {
    const old = nodeDriver(file)
    await old.execute(`CREATE TABLE attempts (
      id INTEGER PRIMARY KEY, deck_id TEXT NOT NULL, item_id TEXT NOT NULL, ts INTEGER NOT NULL, day INTEGER NOT NULL,
      mode TEXT NOT NULL, stage TEXT NOT NULL, outcome TEXT NOT NULL, rating TEXT, typed TEXT NOT NULL,
      confused_with TEXT, first_key_ms INTEGER, total_ms INTEGER NOT NULL, keystrokes INTEGER NOT NULL,
      backspaces INTEGER NOT NULL, view TEXT)`)
    await old.execute(
      `INSERT INTO attempts (deck_id, item_id, ts, day, mode, stage, outcome, rating, typed, total_ms, keystrokes, backspaces)
       VALUES ('flags', 'jp', 1, 20771, 'review', 'recall', 'clean', 'good', 'japan', 900, 5, 0)`,
    )
    await old.close()

    const store = await SqliteStore.open(nodeDriver(file))
    const run = attempt({ ts: 2, mode: 'speedrun', rating: null, run: 1 })
    await store.append(run)
    const loaded = await store.load()
    expect(loaded).toHaveLength(2)
    expect(loaded[0]).toMatchObject({ itemId: 'jp', mode: 'review', run: null })
    expect(loaded[1]).toEqual(run)
    await store.close()

    // Opening it a second time does not try to add the column again.
    const again = await SqliteStore.open(nodeDriver(file))
    expect(await again.load()).toHaveLength(2)
    await again.close()
  })

  it('keeps the log across a close and reopen', async () => {
    const first = await SqliteStore.open(nodeDriver(file))
    for (const entry of log) await first.append(entry)
    await first.close()

    const second = await SqliteStore.open(nodeDriver(file))
    expect(await second.load()).toEqual(log)
    await second.append(attempt({ ts: 1_794_000_004_000, itemId: 'de' }))
    expect(await second.load()).toHaveLength(log.length + 1)
    await second.close()
  })

  it('keeps the order when attempts are appended without waiting', async () => {
    const store = await SqliteStore.open(nodeDriver(file))
    const sameMoment = log.map((entry, index) => ({ ...entry, ts: 5, keystrokes: index }))
    await Promise.all(sameMoment.map((entry) => store.append(entry)))
    expect((await store.load()).map((entry) => entry.keystrokes)).toEqual(log.map((_entry, index) => index))
    await store.close()
  })

  it('stores fractional times as whole milliseconds', async () => {
    const store = await SqliteStore.open(nodeDriver(file))
    await store.append(attempt({ ts: 10.6, firstKeyMs: 1.4, totalMs: 99.5 }))
    expect((await store.load())[0]).toMatchObject({ ts: 11, firstKeyMs: 1, totalMs: 100 })
    await store.close()
  })
})

describe('MemoryStore', () => {
  it('keeps the log for as long as it lives', async () => {
    const store = new MemoryStore()
    for (const entry of log) await store.append(entry)
    expect(await store.load()).toEqual(log)
  })

  it('reads back what an earlier store wrote to the same slot', async () => {
    let text: string | null = null
    const slot: TextSlot = { read: () => text, write: (next) => (text = next) }
    const first = new MemoryStore(slot)
    for (const entry of log) await first.append(entry)
    expect(await new MemoryStore(slot).load()).toEqual(log)
  })

  it('treats a damaged slot as no progress', async () => {
    const slot: TextSlot = { read: () => '{not json', write: () => {} }
    expect(await new MemoryStore(slot).load()).toEqual([])
  })
})

describe('removing a set\'s progress', () => {
  it('erases only that set from SQLite, and stays erased after reopening', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'typecard-reset-'))
    const file = join(dir, 'progress.db')
    const store = await SqliteStore.open(nodeDriver(file))
    await store.append(attempt({ deckId: 'flags' }))
    await store.append(attempt({ deckId: 'tables', itemId: '7x8' }))
    await store.append(attempt({ deckId: 'flags', itemId: 'fr' }))
    await store.removeDeck('flags')
    expect((await store.load()).map((entry) => entry.deckId)).toEqual(['tables'])
    await store.close()
    const again = await SqliteStore.open(nodeDriver(file))
    expect((await again.load()).map((entry) => entry.deckId)).toEqual(['tables'])
    await again.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('erases only that set from memory and from its slot', async () => {
    let text: string | null = null
    const slot: TextSlot = { read: () => text, write: (next) => (text = next) }
    const store = new MemoryStore(slot)
    await store.append(attempt({ deckId: 'flags' }))
    await store.append(attempt({ deckId: 'tables' }))
    await store.removeDeck('flags')
    expect((await store.load()).map((entry) => entry.deckId)).toEqual(['tables'])
    expect((await new MemoryStore(slot).load()).map((entry) => entry.deckId)).toEqual(['tables'])
  })
})

describe('per-set options', () => {
  it('saves, replaces and clears a lesson size in SQLite, across a reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'typecard-options-'))
    const file = join(dir, 'progress.db')
    const store = await SqliteStore.open(nodeDriver(file))
    expect(await store.loadOptions()).toEqual({})
    await store.saveOptions('flags', { lessonSize: 12 })
    await store.saveOptions('flags', { lessonSize: 5 })
    await store.saveOptions('tables', { lessonSize: 10 })
    await store.close()
    const again = await SqliteStore.open(nodeDriver(file))
    expect(await again.loadOptions()).toEqual({ flags: { lessonSize: 5 }, tables: { lessonSize: 10 } })
    await again.saveOptions('flags', {})
    expect(await again.loadOptions()).toEqual({ tables: { lessonSize: 10 } })

    // A set's folder in the sidebar is kept too, alone or beside other options.
    await again.saveOptions('elements', { group: 'Chemistry' })
    await again.saveOptions('tables', { lessonSize: 10, group: 'Maths' })
    await again.close()
    const third = await SqliteStore.open(nodeDriver(file))
    expect(await third.loadOptions()).toEqual({ tables: { lessonSize: 10, group: 'Maths' }, elements: { group: 'Chemistry' } })
    await third.saveOptions('elements', {})
    expect(await third.loadOptions()).toEqual({ tables: { lessonSize: 10, group: 'Maths' } })
    await third.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('keeps options in the memory store\'s own slot', async () => {
    let text: string | null = null
    const options: TextSlot = { read: () => text, write: (next) => (text = next) }
    const store = new MemoryStore(null, options)
    await store.saveOptions('flags', { lessonSize: 4 })
    expect(await new MemoryStore(null, options).loadOptions()).toEqual({ flags: { lessonSize: 4 } })
  })
})

describe('unfinished lessons', () => {
  it('keeps one per set in SQLite, replaces it, and forgets it on null', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'typecard-paused-'))
    const file = join(dir, 'progress.db')
    const store = await SqliteStore.open(nodeDriver(file))
    expect(await store.loadPaused()).toEqual({})
    await store.savePaused('flags', { version: 1, pos: 3 })
    await store.savePaused('flags', { version: 1, pos: 4 })
    await store.savePaused('tables', { version: 1, pos: 0 })
    await store.close()
    const again = await SqliteStore.open(nodeDriver(file))
    expect(await again.loadPaused()).toEqual({ flags: { version: 1, pos: 4 }, tables: { version: 1, pos: 0 } })
    await again.savePaused('flags', null)
    expect(await again.loadPaused()).toEqual({ tables: { version: 1, pos: 0 } })
    await again.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('keeps them in the memory store\'s own slot', async () => {
    let text: string | null = null
    const slot: TextSlot = { read: () => text, write: (next) => (text = next) }
    await new MemoryStore(null, null, slot).savePaused('flags', { pos: 2 })
    expect(await new MemoryStore(null, null, slot).loadPaused()).toEqual({ flags: { pos: 2 } })
  })
})

describe('turned-off answers', () => {
  it('are kept with the lesson size, and upgrade a database made before they existed', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'typecard-turned-off-'))
    const file = join(dir, 'progress.db')
    // A vault from before: deck_options without the turned_off column.
    const old = new DatabaseSync(file)
    old.exec('CREATE TABLE deck_options (deck_id TEXT PRIMARY KEY, lesson_size INTEGER)')
    old.exec("INSERT INTO deck_options VALUES ('flags', 6)")
    old.close()

    const store = await SqliteStore.open(nodeDriver(file))
    expect(await store.loadOptions()).toEqual({ flags: { lessonSize: 6 } })
    await store.saveOptions('flags', { lessonSize: 6, turnedOff: { ba: ['Bosnia'], gb: ['UK', 'Britain'] } })
    await store.saveOptions('tables', { turnedOff: { x: ['y'] } })
    await store.close()

    const again = await SqliteStore.open(nodeDriver(file))
    expect(await again.loadOptions()).toEqual({
      flags: { lessonSize: 6, turnedOff: { ba: ['Bosnia'], gb: ['UK', 'Britain'] } },
      tables: { turnedOff: { x: ['y'] } },
    })
    await again.saveOptions('tables', {})
    expect(Object.keys(await again.loadOptions())).toEqual(['flags'])
    await again.close()
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('question edits', () => {
  it('are kept with the other options, and survive a reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'typecard-edits-'))
    const file = join(dir, 'progress.db')
    const store = await SqliteStore.open(nodeDriver(file))
    const edits = { ba: { answers: ['Bosnia and Herzegovina', 'BiH'], clue: 'Balkans', explain: null }, jp: { src: 'JP' } }
    await store.saveOptions('flags', { edits })
    await store.close()
    const again = await SqliteStore.open(nodeDriver(file))
    expect(await again.loadOptions()).toEqual({ flags: { edits } })
    await again.saveOptions('flags', {})
    expect(await again.loadOptions()).toEqual({})
    await again.close()
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('order of new items', () => {
  it('is kept with the other options, and survives a reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'typecard-order-'))
    const file = join(dir, 'progress.db')
    const store = await SqliteStore.open(nodeDriver(file))
    await store.saveOptions('tables', { newOrder: 'set', lessonSize: 6 })
    await store.close()
    const again = await SqliteStore.open(nodeDriver(file))
    expect(await again.loadOptions()).toEqual({ tables: { newOrder: 'set', lessonSize: 6 } })
    await again.close()
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('approvals', () => {
  it('are kept with the other options, and an empty one is not the same as none', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'typecard-approved-'))
    const file = join(dir, 'progress.db')
    const store = await SqliteStore.open(nodeDriver(file))
    await store.saveOptions('gases', { approved: { He: '0abc', Ne: '0def' }, lessonSize: 4 })
    await store.saveOptions('empty', { approved: {} })
    await store.close()
    const again = await SqliteStore.open(nodeDriver(file))
    expect(await again.loadOptions()).toEqual({ gases: { approved: { He: '0abc', Ne: '0def' }, lessonSize: 4 }, empty: { approved: {} } })
    await again.close()
    rmSync(dir, { recursive: true, force: true })
  })
})
