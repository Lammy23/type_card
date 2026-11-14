import { normalizer } from './fold.ts'
import type { Deck, Item, Prompt } from './types.ts'

/** A deck file that cannot be used, with a message meant for the person who wrote it. */
export class DeckError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DeckError'
  }
}

export const DEFAULT_LESSON_SIZE = 8

type Json = Record<string, unknown>
type Generator = (options: Json, where: string) => Item[]

/** Rules that build a set's items, named by `generate.rule` in deck.json. */
const GENERATORS: Record<string, Generator> = {
  'times-tables': timesTables,
}

/**
 * Turn the contents of deck.json, and of items.json if the set has one, into
 * a Deck. Throws a DeckError that says what is wrong and where.
 */
export function parseDeck(raw: unknown, rawItems?: unknown): Deck {
  if (!isObject(raw)) throw new DeckError('deck.json must hold an object')
  const id = requireString(raw.id, 'deck.json', 'id')
  const where = `deck "${id}"`

  const fold = optionalBoolean(raw.fold, where, 'fold') ?? true
  const mixups = raw.mixups ?? 'instant'
  if (mixups !== 'instant' && mixups !== 'enter') {
    throw new DeckError(`${where}: "mixups" must be "instant" or "enter"`)
  }
  const lessonSize = raw.lessonSize ?? DEFAULT_LESSON_SIZE
  if (typeof lessonSize !== 'number' || !Number.isInteger(lessonSize) || lessonSize < 1) {
    throw new DeckError(`${where}: "lessonSize" must be a whole number of 1 or more`)
  }

  const items = readItems(raw, rawItems, where)
  if (items.length === 0) throw new DeckError(`${where}: the set has no items`)

  const normalize = normalizer(fold)
  const seen = new Set<string>()
  for (const item of items) {
    if (seen.has(item.id)) throw new DeckError(`${where}: two items share the id "${item.id}"`)
    seen.add(item.id)
    if (item.answers.some((answer) => normalize(answer) === '')) {
      throw new DeckError(`${where}: item "${item.id}" has an answer with nothing to type in it`)
    }
  }

  return {
    id,
    name: requireString(raw.name, where, 'name'),
    description: optionalString(raw.description, where, 'description') ?? '',
    fold,
    mixups,
    lessonSize,
    items,
  }
}

/** The set cut into lessons, in order. The last one may be short. */
export function lessonsOf(deck: Pick<Deck, 'items' | 'lessonSize'>): Item[][] {
  const lessons: Item[][] = []
  for (let start = 0; start < deck.items.length; start += deck.lessonSize) {
    lessons.push(deck.items.slice(start, start + deck.lessonSize))
  }
  return lessons
}

function readItems(raw: Json, rawItems: unknown, where: string): Item[] {
  if (raw.generate !== undefined) {
    if (!isObject(raw.generate)) throw new DeckError(`${where}: "generate" must be an object`)
    const rule = requireString(raw.generate.rule, where, 'generate.rule')
    const generator = GENERATORS[rule]
    if (!generator) {
      const known = Object.keys(GENERATORS).join(', ')
      throw new DeckError(`${where}: unknown generate.rule "${rule}". Known rules: ${known}`)
    }
    return generator(raw.generate, where)
  }
  const list = rawItems ?? raw.items
  if (!Array.isArray(list)) {
    throw new DeckError(`${where}: needs "items" (a list, here or in items.json) or "generate"`)
  }
  return list.map((entry, index) => parseItem(entry, `${where}, item ${index + 1}`))
}

function parseItem(raw: unknown, where: string): Item {
  if (!isObject(raw)) throw new DeckError(`${where}: must be an object`)
  const id = requireString(raw.id, where, 'id')
  const at = `${where} ("${id}")`

  if (!Array.isArray(raw.answers) || raw.answers.length === 0) {
    throw new DeckError(`${at}: "answers" must list at least one answer`)
  }
  const answers = raw.answers.map((answer) => {
    if (typeof answer !== 'string') throw new DeckError(`${at}: every answer must be text`)
    return answer
  })

  const item: Item = { id, answers, prompt: parsePrompt(raw.prompt, at) }
  const clue = optionalString(raw.clue, at, 'clue')
  const explain = optionalString(raw.explain, at, 'explain')
  if (clue !== undefined) item.clue = clue
  if (explain !== undefined) item.explain = explain
  if (raw.group !== undefined) {
    if (typeof raw.group !== 'number') throw new DeckError(`${at}: "group" must be a number`)
    item.group = raw.group
  }
  return item
}

function parsePrompt(raw: unknown, where: string): Prompt {
  if (!isObject(raw)) throw new DeckError(`${where}: "prompt" must be an object`)
  const type = raw.type
  if (type !== 'text' && type !== 'latex') {
    throw new DeckError(`${where}: unknown prompt type ${JSON.stringify(type)}. Known types: text, latex`)
  }
  return { type, src: requireString(raw.src, where, 'prompt.src') }
}

/** Every product from `from` × `from` to `to` × `to`, one table after another. */
function timesTables(options: Json, where: string): Item[] {
  const from = options.from ?? 2
  const to = options.to ?? 12
  if (!isWholeNumber(from) || !isWholeNumber(to) || from < 0 || to < from) {
    throw new DeckError(`${where}: times-tables needs whole numbers with "from" no greater than "to"`)
  }
  const items: Item[] = []
  for (let a = from; a <= to; a++) {
    for (let b = from; b <= to; b++) {
      items.push({
        id: `${a}x${b}`,
        answers: [String(a * b)],
        prompt: { type: 'latex', src: `${a} \\times ${b}` },
        clue: b === 2 ? `${a} + ${a}` : `${a} × ${b - 1} = ${a * (b - 1)}, plus ${a}`,
        explain: `${a} × ${b} = ${a * b}.`,
        group: a,
      })
    }
  }
  return items
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function requireString(value: unknown, where: string, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DeckError(`${where}: "${field}" must be text and cannot be empty`)
  }
  return value
}

function optionalString(value: unknown, where: string, field: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new DeckError(`${where}: "${field}" must be text`)
  return value
}

function optionalBoolean(value: unknown, where: string, field: string): boolean | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'boolean') throw new DeckError(`${where}: "${field}" must be true or false`)
  return value
}
