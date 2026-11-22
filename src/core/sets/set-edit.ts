import { contentFindings, type Finding } from './check.ts'
import { inspectDeck } from './deck.ts'
import type { ItemEdit } from './edit.ts'
import type { Deck } from './types.ts'
import { deckJsonText, itemsJsonText } from './write.ts'

/**
 * Editing a set's own files.
 *
 * A set the person made is plain files, and an edit made in the app goes
 * into them, so the file stays the whole truth about the set: what an agent
 * reads, what Git shows, what a sync tool copies. The files are edited as
 * the JSON they are, not as the set the loader makes of them, so a field the
 * app does not read survives an edit untouched.
 */

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/** A set's two files as text. `itemsJson` is null for a set that keeps its list in deck.json. */
export interface SetSource {
  deckJson: string
  itemsJson: string | null
}

/** A set's files, opened for editing: deck.json as it is, and the list of items or records wherever it is kept. */
export interface OpenSet {
  deck: Json
  /** The items, or the records of a set with `cards`. */
  list: Json[]
  /** Which file the list is in. */
  listIn: 'items.json' | 'deck.json'
}

/** Open a set's files for editing. Null when they cannot be edited as a list: not JSON, or built by a rule. */
export function openSet(source: SetSource): OpenSet | null {
  try {
    const deck: unknown = JSON.parse(source.deckJson)
    if (!isObject(deck) || deck.generate !== undefined) return null
    const inFile = source.itemsJson !== null
    const list: unknown = inFile ? JSON.parse(source.itemsJson ?? '') : deck.items
    if (!Array.isArray(list) || !list.every(isObject)) return null
    return { deck, list, listIn: inFile ? 'items.json' : 'deck.json' }
  } catch {
    return null
  }
}

/** The files as they would be written with a changed list. Only the file that holds the list changes. */
export function withList(set: OpenSet, source: SetSource, list: readonly Json[]): SetSource {
  if (set.listIn === 'items.json') return { deckJson: source.deckJson, itemsJson: itemsJsonText(list) }
  return { deckJson: deckJsonText({ ...set.deck, items: list }), itemsJson: null }
}

export interface Judged {
  /** The set the list makes, when the app can load it. */
  deck: Deck | null
  /** Why it cannot be loaded. While there are any, nothing is written. */
  errors: string[]
  /** What loads and is probably a mistake. */
  warnings: Finding[]
  /** The rows, counted from 0, that an error or a warning is about. */
  rows: Set<number>
}

/** Run the loader and the checker over a list being edited, and say which rows they object to. */
export function judge(set: OpenSet, list: readonly Json[]): Judged {
  const { deck, problems } = inspectDeck(set.listIn === 'items.json' ? set.deck : { ...set.deck, items: list }, set.listIn === 'items.json' ? list : undefined)
  const rows = new Set<number>()
  for (const problem of problems) {
    // The loader names a row by its place: `item 3 ("Ne")`, `record 2`.
    const place = /\b(?:item|record) (\d+)\b/.exec(problem)
    if (place) rows.add(Number(place[1]) - 1)
    // And a clash of ids, or a fault found once the items were all read, by the id. An item made from a record is `record:card`.
    const named = /share the id "([^"]*)"/.exec(problem) ?? /\bitem "([^"]*)"/.exec(problem)
    if (named) {
      const ids = [named[1], named[1].slice(0, Math.max(0, named[1].lastIndexOf(':')))]
      list.forEach((entry, index) => typeof entry.id === 'string' && ids.includes(entry.id) && rows.add(index))
    }
  }
  const warnings = deck ? contentFindings(deck).filter((finding) => finding.level === 'warning') : []
  for (const warning of warnings) {
    if (warning.item === undefined) continue
    // An item made from a record is named `record:card`.
    const ids = [warning.item, warning.item.slice(0, Math.max(0, warning.item.lastIndexOf(':')))]
    list.forEach((entry, index) => typeof entry.id === 'string' && ids.includes(entry.id) && rows.add(index))
  }
  return { deck, errors: problems, warnings, rows }
}

/**
 * One item of a plain list with an edit from the edit page laid into it. The
 * edit holds only what changed: `null` takes a clue or an explanation away.
 * Null back when the list has no such item.
 */
export function withItemEdit(list: readonly Json[], id: string, edit: ItemEdit): Json[] | null {
  const at = list.findIndex((entry) => entry.id === id)
  if (at < 0) return null
  const entry: Json = { ...list[at] }
  if (edit.answers) entry.answers = [...edit.answers]
  for (const field of ['clue', 'explain'] as const) {
    const value = edit[field]
    if (value === null) delete entry[field]
    else if (value !== undefined) entry[field] = value
  }
  if (edit.src !== undefined && isObject(entry.prompt)) entry.prompt = { ...entry.prompt, src: edit.src }
  return list.map((other, index) => (index === at ? entry : other))
}

/** An id no entry of the list has yet: `new-1`, `new-2`. */
export function freshId(list: readonly Json[]): string {
  const taken = new Set(list.map((entry) => entry.id))
  let n = 1
  while (taken.has(`new-${n}`)) n++
  return `new-${n}`
}

/** Text typed into a cell that holds several answers: split at semicolons, trimmed, blanks dropped. */
export function splitAnswers(text: string): string[] {
  return text
    .split(';')
    .map((answer) => answer.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
}

export function joinAnswers(answers: readonly string[]): string {
  return answers.join('; ')
}
