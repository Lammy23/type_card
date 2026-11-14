import type { Attempt } from '../core/types.ts'
import type { DeckOptions, Store } from './store.ts'

/**
 * The few calls this store needs from a SQLite connection. The Tauri SQL
 * plugin has this shape, and so does a thin wrapper over Node's SQLite, which
 * is what the tests run against.
 */
export interface SqlDriver {
  execute(sql: string, params?: unknown[]): Promise<unknown>
  select<T>(sql: string, params?: unknown[]): Promise<T[]>
  close(): Promise<unknown>
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY,
    deck_id TEXT NOT NULL,
    item_id TEXT NOT NULL,
    ts INTEGER NOT NULL,
    day INTEGER NOT NULL,
    mode TEXT NOT NULL,
    stage TEXT NOT NULL,
    outcome TEXT NOT NULL,
    rating TEXT,
    typed TEXT NOT NULL,
    confused_with TEXT,
    first_key_ms INTEGER,
    total_ms INTEGER NOT NULL,
    keystrokes INTEGER NOT NULL,
    backspaces INTEGER NOT NULL,
    view TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS attempts_by_item ON attempts (deck_id, item_id)',
  `CREATE TABLE IF NOT EXISTS deck_options (
    deck_id TEXT PRIMARY KEY,
    lesson_size INTEGER
  )`,
]

interface Row {
  deck_id: string
  item_id: string
  ts: number
  day: number
  mode: Attempt['mode']
  stage: Attempt['stage']
  outcome: Attempt['outcome']
  rating: Attempt['rating']
  typed: string
  confused_with: string | null
  first_key_ms: number | null
  total_ms: number
  keystrokes: number
  backspaces: number
  run: number | null
}

/** The attempt log in a SQLite file. */
export class SqliteStore implements Store {
  private readonly db: SqlDriver
  /** Writes are chained so the log keeps the order the attempts happened in. */
  private last: Promise<unknown> = Promise.resolve()

  private constructor(db: SqlDriver) {
    this.db = db
  }

  /** Open the log, creating its table the first time. */
  static async open(db: SqlDriver): Promise<SqliteStore> {
    for (const statement of SCHEMA) await db.execute(statement)
    // A log made before speedruns has no column for the run an attempt was in.
    const columns = await db.select<{ name: string }>('PRAGMA table_info(attempts)')
    if (!columns.some((column) => column.name === 'run')) await db.execute('ALTER TABLE attempts ADD COLUMN run INTEGER')
    return new SqliteStore(db)
  }

  async load(): Promise<Attempt[]> {
    await this.last.catch(() => {})
    const rows = await this.db.select<Row>(
      `SELECT deck_id, item_id, ts, day, mode, stage, outcome, rating, typed, confused_with,
              first_key_ms, total_ms, keystrokes, backspaces, run
       FROM attempts ORDER BY ts, id`,
    )
    return rows.map((row) => ({
      deckId: row.deck_id,
      itemId: row.item_id,
      ts: row.ts,
      day: row.day,
      mode: row.mode,
      stage: row.stage,
      outcome: row.outcome,
      rating: row.rating,
      typed: row.typed,
      confusedWith: row.confused_with,
      firstKeyMs: row.first_key_ms,
      totalMs: row.total_ms,
      keystrokes: row.keystrokes,
      backspaces: row.backspaces,
      run: row.run,
    }))
  }

  append(attempt: Attempt): Promise<void> {
    const write = this.last
      .catch(() => {})
      .then(() =>
        this.db.execute(
          `INSERT INTO attempts (deck_id, item_id, ts, day, mode, stage, outcome, rating, typed, confused_with,
                                 first_key_ms, total_ms, keystrokes, backspaces, run)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            attempt.deckId,
            attempt.itemId,
            Math.round(attempt.ts),
            attempt.day,
            attempt.mode,
            attempt.stage,
            attempt.outcome,
            attempt.rating,
            attempt.typed,
            attempt.confusedWith,
            attempt.firstKeyMs === null ? null : Math.round(attempt.firstKeyMs),
            Math.round(attempt.totalMs),
            attempt.keystrokes,
            attempt.backspaces,
            attempt.run == null ? null : Math.round(attempt.run),
          ],
        ),
      )
    this.last = write
    return write.then(() => {})
  }

  removeDeck(deckId: string): Promise<void> {
    const write = this.last.catch(() => {}).then(() => this.db.execute('DELETE FROM attempts WHERE deck_id = ?', [deckId]))
    this.last = write
    return write.then(() => {})
  }

  async loadOptions(): Promise<Record<string, DeckOptions>> {
    await this.last.catch(() => {})
    const rows = await this.db.select<{ deck_id: string; lesson_size: number | null }>('SELECT deck_id, lesson_size FROM deck_options')
    const options: Record<string, DeckOptions> = {}
    for (const row of rows) {
      if (row.lesson_size !== null) options[row.deck_id] = { lessonSize: row.lesson_size }
    }
    return options
  }

  saveOptions(deckId: string, options: DeckOptions): Promise<void> {
    const write = this.last
      .catch(() => {})
      .then(() =>
        options.lessonSize === undefined
          ? this.db.execute('DELETE FROM deck_options WHERE deck_id = ?', [deckId])
          : this.db.execute(
              `INSERT INTO deck_options (deck_id, lesson_size) VALUES (?, ?)
               ON CONFLICT(deck_id) DO UPDATE SET lesson_size = excluded.lesson_size`,
              [deckId, options.lessonSize],
            ),
      )
    this.last = write
    return write.then(() => {})
  }

  async close(): Promise<void> {
    await this.last.catch(() => {})
    await this.db.close()
  }
}
