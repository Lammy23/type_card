import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import type { Attempt } from '../core/types.ts'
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
    ...overrides,
  }
}

const log = [
  attempt({ stage: 'copy', rating: null, typed: 'Japan' }),
  attempt({ ts: 1_794_000_001_000, stage: 'cue', outcome: 'blank', rating: null, typed: '', firstKeyMs: null }),
  attempt({ ts: 1_794_000_002_000, outcome: 'confusion', rating: 'again', typed: "côte d'ivoire", confusedWith: 'ci' }),
  attempt({ ts: 1_794_000_003_000, itemId: 'fr', mode: 'pretest', rating: 'easy' }),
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

  it('keeps the log across a close and reopen', async () => {
    const first = await SqliteStore.open(nodeDriver(file))
    for (const entry of log) await first.append(entry)
    await first.close()

    const second = await SqliteStore.open(nodeDriver(file))
    expect(await second.load()).toEqual(log)
    await second.append(attempt({ ts: 1_794_000_004_000, itemId: 'de' }))
    expect(await second.load()).toHaveLength(5)
    await second.close()
  })

  it('keeps the order when attempts are appended without waiting', async () => {
    const store = await SqliteStore.open(nodeDriver(file))
    const sameMoment = log.map((entry, index) => ({ ...entry, ts: 5, keystrokes: index }))
    await Promise.all(sameMoment.map((entry) => store.append(entry)))
    expect((await store.load()).map((entry) => entry.keystrokes)).toEqual([0, 1, 2, 3])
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
