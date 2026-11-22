import type { Attempt } from '../core/sets/types.ts'
import type { ItemEdit } from '../core/sets/edit.ts'
import type { Approved } from '../core/study/review.ts'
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
  `CREATE TABLE IF NOT EXISTS paused_lessons (
    deck_id TEXT PRIMARY KEY,
    state TEXT NOT NULL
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

/** Turned-off answers as stored: a JSON object of item id to a list of answers. Anything else is none. */
function parseTurnedOff(text: string | null): Record<string, string[]> | null {
  if (!text) return null
  try {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const out: Record<string, string[]> = {}
    for (const [itemId, answers] of Object.entries(parsed)) {
      if (Array.isArray(answers)) out[itemId] = answers.filter((answer): answer is string => typeof answer === 'string')
    }
    return Object.keys(out).length > 0 ? out : null
  } catch {
    return null
  }
}

/** Approvals as stored: a JSON object of item id to stamp. Anything else means the set was never approved. */
function parseApproved(text: string | null): Approved | null {
  if (!text) return null
  try {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  } catch {
    return null
  }
}

/** Question edits as stored: a JSON object of item id to the fields changed. Anything unreadable is left out. */
function parseEdits(text: string | null): Record<string, ItemEdit> | null {
  if (!text) return null
  try {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const out: Record<string, ItemEdit> = {}
    for (const [itemId, raw] of Object.entries(parsed as Record<string, unknown>)) {
      if (!raw || typeof raw !== 'object') continue
      const fields = raw as Record<string, unknown>
      const edit: ItemEdit = {}
      if (Array.isArray(fields.answers) && fields.answers.every((answer) => typeof answer === 'string') && fields.answers.length > 0) {
        edit.answers = fields.answers as string[]
      }
      if (typeof fields.clue === 'string' || fields.clue === null) edit.clue = fields.clue
      if (typeof fields.explain === 'string' || fields.explain === null) edit.explain = fields.explain
      if (typeof fields.src === 'string') edit.src = fields.src
      if (Object.keys(edit).length > 0) out[itemId] = edit
    }
    return Object.keys(out).length > 0 ? out : null
  } catch {
    return null
  }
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
    // Nor do options saved before other answers could be turned off.
    const optionColumns = await db.select<{ name: string }>('PRAGMA table_info(deck_options)')
    if (!optionColumns.some((column) => column.name === 'turned_off')) await db.execute('ALTER TABLE deck_options ADD COLUMN turned_off TEXT')
    if (!optionColumns.some((column) => column.name === 'edits')) await db.execute('ALTER TABLE deck_options ADD COLUMN edits TEXT')
    if (!optionColumns.some((column) => column.name === 'new_order')) await db.execute('ALTER TABLE deck_options ADD COLUMN new_order TEXT')
    if (!optionColumns.some((column) => column.name === 'approved')) await db.execute('ALTER TABLE deck_options ADD COLUMN approved TEXT')
    if (!optionColumns.some((column) => column.name === 'group_name')) await db.execute('ALTER TABLE deck_options ADD COLUMN group_name TEXT')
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
    const rows = await this.db.select<{
      deck_id: string
      lesson_size: number | null
      turned_off: string | null
      edits: string | null
      new_order: string | null
      approved: string | null
      group_name: string | null
    }>('SELECT deck_id, lesson_size, turned_off, edits, new_order, approved, group_name FROM deck_options')
    const options: Record<string, DeckOptions> = {}
    for (const row of rows) {
      const chosen: DeckOptions = {}
      if (row.lesson_size !== null) chosen.lessonSize = row.lesson_size
      if (row.new_order === 'set' || row.new_order === 'random') chosen.newOrder = row.new_order
      const turnedOff = parseTurnedOff(row.turned_off)
      if (turnedOff) chosen.turnedOff = turnedOff
      const edits = parseEdits(row.edits)
      if (edits) chosen.edits = edits
      const approved = parseApproved(row.approved)
      if (approved) chosen.approved = approved
      if (row.group_name !== null && row.group_name.trim() !== '') chosen.group = row.group_name
      if (Object.keys(chosen).length > 0) options[row.deck_id] = chosen
    }
    return options
  }

  saveOptions(deckId: string, options: DeckOptions): Promise<void> {
    const write = this.last
      .catch(() => {})
      .then(() =>
        options.lessonSize === undefined && !options.turnedOff && !options.edits && !options.newOrder && !options.approved && !options.group
          ? this.db.execute('DELETE FROM deck_options WHERE deck_id = ?', [deckId])
          : this.db.execute(
              `INSERT INTO deck_options (deck_id, lesson_size, turned_off, edits, new_order, approved, group_name) VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(deck_id) DO UPDATE SET
                 lesson_size = excluded.lesson_size, turned_off = excluded.turned_off,
                 edits = excluded.edits, new_order = excluded.new_order, approved = excluded.approved,
                 group_name = excluded.group_name`,
              [
                deckId,
                options.lessonSize ?? null,
                options.turnedOff ? JSON.stringify(options.turnedOff) : null,
                options.edits ? JSON.stringify(options.edits) : null,
                options.newOrder ?? null,
                options.approved ? JSON.stringify(options.approved) : null,
                options.group ?? null,
              ],
            ),
      )
    this.last = write
    return write.then(() => {})
  }

  async loadPaused(): Promise<Record<string, unknown>> {
    await this.last.catch(() => {})
    const rows = await this.db.select<{ deck_id: string; state: string }>('SELECT deck_id, state FROM paused_lessons')
    const paused: Record<string, unknown> = {}
    for (const row of rows) {
      try {
        paused[row.deck_id] = JSON.parse(row.state)
      } catch {
        // A damaged row is a lesson that cannot be taken up. It is left out.
      }
    }
    return paused
  }

  savePaused(deckId: string, state: unknown): Promise<void> {
    const write = this.last
      .catch(() => {})
      .then(() =>
        state === null || state === undefined
          ? this.db.execute('DELETE FROM paused_lessons WHERE deck_id = ?', [deckId])
          : this.db.execute(
              `INSERT INTO paused_lessons (deck_id, state) VALUES (?, ?)
               ON CONFLICT(deck_id) DO UPDATE SET state = excluded.state`,
              [deckId, JSON.stringify(state)],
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
