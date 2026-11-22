import { normalizer } from '../answers/fold.ts'
import {
  FIELD_KINDS,
  MIXUPS,
  MODEL_VIEWS,
  NEAR_MISS,
  NEW_ORDERS,
  PROMPT_TYPES,
  type CardType,
  type Deck,
  type FieldKind,
  type Item,
  type ModelView,
  type Prompt,
  type SceneFile,
  type SetRecord,
} from './types.ts'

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
export const GENERATE_RULES: readonly string[] = Object.keys(GENERATORS)

export interface ParseOptions {
  /** Turns an image path inside the set's folder into an address the app can load. */
  asset?: (relative: string) => string | undefined
}

/**
 * Turn the contents of deck.json, and of items.json if the set has one, into
 * a Deck. Throws a DeckError that says what is wrong and where.
 */
export function parseDeck(raw: unknown, rawItems?: unknown, options: ParseOptions = {}): Deck {
  return read(raw, rawItems, options, null)
}

/**
 * The same reading, for a checker: a mistake inside one item does not stop
 * the rest from being read, so every faulty item is named in one pass. The
 * set is only handed back when nothing at all is wrong with it.
 */
export function inspectDeck(raw: unknown, rawItems?: unknown, options: ParseOptions = {}): { deck: Deck | null; problems: string[] } {
  const problems: string[] = []
  try {
    const deck = read(raw, rawItems, options, problems)
    return { deck: problems.length === 0 ? deck : null, problems }
  } catch (error) {
    if (error instanceof Stop) return { deck: null, problems }
    if (!(error instanceof DeckError)) throw error
    return { deck: null, problems: [...problems, error.message] }
  }
}

/** Thrown to stop reading once the faults in the items have all been gathered. */
class Stop extends Error {}

/** `gathered` is where faults in single items go instead of being thrown. Null throws the first. */
function read(raw: unknown, rawItems: unknown, options: ParseOptions, gathered: string[] | null): Deck {
  /** A fault in one item: thrown, or noted so the next item is still read. */
  const fault = (message: string) => {
    if (!gathered) throw new DeckError(message)
    gathered.push(message)
  }

  if (!isObject(raw)) throw new DeckError('deck.json must hold an object')
  const id = requireString(raw.id, 'deck.json', 'id')
  const where = `deck "${id}"`

  const fold = optionalBoolean(raw.fold, where, 'fold') ?? true
  const mixups = oneOf(raw.mixups, MIXUPS, where, 'mixups')
  const nearMiss = oneOf(raw.nearMiss, NEAR_MISS, where, 'nearMiss')
  const lessonSize = raw.lessonSize === undefined ? DEFAULT_LESSON_SIZE : raw.lessonSize
  if (typeof lessonSize !== 'number' || !Number.isInteger(lessonSize) || lessonSize < 1) {
    throw new DeckError(`${where}: "lessonSize" must be a whole number of 1 or more`)
  }
  const newOrder = oneOf(raw.newOrder, NEW_ORDERS, where, 'newOrder')
  const source = optionalString(raw.source, where, 'source')
  // Read by editors, not by the app. Checked only so that it is what an editor expects.
  optionalString(raw.$schema, where, '$schema')

  const before = gathered?.length ?? 0
  // A set is a plain list of items, or records with the kinds of card to make from them.
  const made = raw.cards !== undefined || raw.fields !== undefined ? readRecords(raw, rawItems, where, fault) : null
  const items = made ? made.items : readItems(raw, rawItems, where, fault)
  if (items.length === 0 && (gathered?.length ?? 0) === before) {
    throw new DeckError(made ? `${where}: no record has both the field a card shows and the field it asks for, so the set has no cards` : `${where}: the set has no items`)
  }

  const normalize = normalizer(fold)
  const seen = new Set<string>()
  for (const item of items) {
    if (seen.has(item.id)) fault(`${where}: two items share the id "${item.id}"`)
    seen.add(item.id)
    if (item.answers.some((answer) => normalize(answer) === '')) {
      fault(`${where}: item "${item.id}" has an answer with nothing to type in it`)
    }
    if (item.prompt.type === 'image') {
      const url = options.asset?.(item.prompt.src)
      if (url !== undefined) item.prompt.url = url
    }
  }
  for (const record of made?.records ?? []) {
    for (const { prompt } of Object.values(record.values)) {
      if (prompt.type !== 'image') continue
      const url = options.asset?.(prompt.src)
      if (url !== undefined) prompt.url = url
    }
  }
  // What follows points at items by id. With some of them unread it would only add noise.
  if (gathered && gathered.length > before) throw new Stop()
  linkLookalikes(raw.lookalikes, items, where)
  const scene = readScene(raw.scene, items, where, options)

  return {
    id,
    name: requireString(raw.name, where, 'name'),
    description: optionalString(raw.description, where, 'description') ?? '',
    ...(source !== undefined ? { source } : {}),
    fold,
    mixups,
    nearMiss,
    lessonSize,
    newOrder,
    ...(scene ? { scene } : {}),
    ...(made ? { cards: made.cards, records: made.records, fields: made.fields } : {}),
    ...(raw.generate !== undefined ? { generated: true } : {}),
    items,
  }
}

/**
 * A set of records. `fields` says what each record holds, `cards` says what
 * is asked about it, and every record that has both fields of a card gives
 * one item. The items come one kind of card after another, which is the
 * order they are taught in.
 */
function readRecords(
  raw: Json,
  rawItems: unknown,
  where: string,
  fault: (message: string) => void,
): { cards: CardType[]; records: SetRecord[]; fields: Record<string, FieldKind>; items: Item[] } {
  if (raw.cards === undefined) throw new DeckError(`${where}: "fields" is for a set of records, which also needs "cards"`)
  if (raw.generate !== undefined) throw new DeckError(`${where}: a set has "cards" or "generate", not both`)
  const kinds = readFields(raw.fields, where)
  const cards = readCards(raw.cards, kinds, where)

  const list = rawItems === undefined ? raw.items : rawItems
  if (!Array.isArray(list)) throw new DeckError(`${where}: a set with "cards" needs its records as a list, in items.json or in "items"`)
  const seen = new Set<string>()
  const records = list.flatMap((entry, index) => {
    try {
      const record = parseRecord(entry, kinds, `${where}, record ${index + 1}`)
      if (seen.has(record.id)) throw new DeckError(`${where}: two records share the id "${record.id}"`)
      seen.add(record.id)
      return [record]
    } catch (error) {
      if (!(error instanceof DeckError)) throw error
      fault(error.message)
      return []
    }
  })

  const items = cards.flatMap((card, index) =>
    records.flatMap((record) => {
      const item = cardItem(record, card, index)
      return item ? [item] : []
    }),
  )
  return { cards, records, fields: Object.fromEntries(kinds), items }
}

/** `fields` in deck.json names each field a record can have and says what it holds. */
function readFields(raw: unknown, where: string): Map<string, FieldKind> {
  const allowed = FIELD_KINDS.map((kind) => `"${kind}"`).join(', ')
  if (!isObject(raw) || Object.keys(raw).length === 0) {
    throw new DeckError(`${where}: a set with "cards" needs "fields", which names each field of a record and says what it holds: ${allowed}`)
  }
  const kinds = new Map<string, FieldKind>()
  for (const [name, kind] of Object.entries(raw)) {
    if (name.trim() === '') throw new DeckError(`${where}: "fields" has a field with no name`)
    // A record's own id is written beside its fields, so no field can take the name.
    if (name === 'id') throw new DeckError(`${where}: "fields" cannot name a field "id", which is every record's own id`)
    if (!(FIELD_KINDS as readonly unknown[]).includes(kind)) throw new DeckError(`${where}: field "${name}" must be one of ${allowed}`)
    kinds.set(name, kind as FieldKind)
  }
  return kinds
}

/** `cards` in deck.json lists the kinds of card the set makes, in the order they are taught. */
function readCards(raw: unknown, kinds: ReadonlyMap<string, FieldKind>, where: string): CardType[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new DeckError(`${where}: "cards" must list at least one kind of card`)
  const seen = new Set<string>()
  return raw.map((entry, index) => {
    const here = `${where}, card ${index + 1}`
    if (!isObject(entry)) throw new DeckError(`${here}: must be an object`)
    const id = requireString(entry.id, here, 'id')
    const at = `${where}, card "${id}"`
    // An item's id is the record's and the card's joined by a colon, and has to come apart again.
    if (id.includes(':')) throw new DeckError(`${at}: "id" cannot have a colon in it`)
    if (seen.has(id)) throw new DeckError(`${where}: two cards share the id "${id}"`)
    seen.add(id)

    const field = (name: string, textOnly: boolean, why: string): string => {
      const value = requireString(entry[name], at, name)
      const kind = kinds.get(value)
      if (kind === undefined) throw new DeckError(`${at}: "${name}" names "${value}", which is not in "fields" (${[...kinds.keys()].join(', ')})`)
      if (textOnly && kind !== 'text') throw new DeckError(`${at}: "${name}" must name a text field, since ${why}, and "${value}" is ${kind === 'image' ? 'an image' : kind}`)
      return value
    }
    const show = field('show', false, '')
    const type = field('type', true, 'it is what is typed')
    if (show === type) throw new DeckError(`${at}: shows the field it asks for, "${show}"`)

    const card: CardType = { id, name: entry.name === undefined ? id : requireString(entry.name, at, 'name'), show, type }
    const ask = optionalString(entry.ask, at, 'ask')
    if (ask !== undefined) card.ask = ask
    if (entry.clue !== undefined) card.clue = field('clue', true, 'it is shown as words')
    if (entry.explain !== undefined) card.explain = field('explain', true, 'it is shown as words')
    return card
  })
}

/** One record: its id, and a value for each of the set's fields that it has. */
function parseRecord(raw: unknown, kinds: ReadonlyMap<string, FieldKind>, where: string): SetRecord {
  if (!isObject(raw)) throw new DeckError(`${where}: must be an object`)
  const id = requireString(raw.id, where, 'id')
  const at = `${where} ("${id}")`
  const record: SetRecord = { id, values: {} }
  for (const [name, kind] of kinds) {
    const value = raw[name]
    // A record need not have every field. It gives no card that needs one it lacks.
    if (value === undefined) continue
    if (kind === 'text') {
      const answers: unknown[] = Array.isArray(value) ? value : [value]
      if (answers.length === 0 || !answers.every((answer): answer is string => typeof answer === 'string' && answer.trim() !== '')) {
        throw new DeckError(`${at}: "${name}" must be text, or a list of the answers accepted for it, and cannot be empty. Leave the field out when a record has none`)
      }
      record.values[name] = { prompt: { type: 'text', src: answers[0] }, answers }
    } else {
      if (typeof value !== 'string' || value.trim() === '') {
        throw new DeckError(`${at}: "${name}" must be text and cannot be empty. Leave the field out when a record has none`)
      }
      if (kind === 'image' && !isPathInsideSet(value)) {
        throw new DeckError(`${at}: image "${value}" must be a path inside the set's folder, such as img/name.svg`)
      }
      record.values[name] = { prompt: { type: kind, src: value } }
    }
  }
  return record
}

/** The item one kind of card makes from one record, or null when the record lacks a field it needs. */
function cardItem(record: SetRecord, card: CardType, index: number): Item | null {
  const shown = record.values[card.show]
  const typed = record.values[card.type]
  if (!shown || !typed?.answers) return null
  // Each kind of card is one block on the Mastery screen.
  const item: Item = { id: `${record.id}:${card.id}`, answers: [...typed.answers], prompt: { ...shown.prompt }, group: index + 1, record: record.id, card: card.id }
  if (card.ask !== undefined) item.ask = card.ask
  const clue = card.clue === undefined ? undefined : record.values[card.clue]?.answers?.[0]
  const explain = card.explain === undefined ? undefined : record.values[card.explain]?.answers?.[0]
  if (clue !== undefined) item.clue = clue
  if (explain !== undefined) item.explain = explain
  return item
}

/** `scene` in deck.json is the path of the one GLB that the set's 3D prompts point into. */
function readScene(raw: unknown, items: Item[], where: string, options: ParseOptions): SceneFile | undefined {
  const needed = items.find((item) => item.prompt.type === 'model3d')
  if (raw === undefined) {
    if (needed) throw new DeckError(`${where}: item "${needed.id}" is a 3D prompt, so deck.json needs "scene", such as "scene.glb"`)
    return undefined
  }
  // Either the path alone, or the path with how near the view may come.
  const src = isObject(raw) ? raw.src : raw
  if (typeof src !== 'string' || !isPathInsideSet(src)) {
    throw new DeckError(`${where}: "scene" must be a path inside the set's folder, such as scene.glb`)
  }
  const scene: SceneFile = { src }
  const url = options.asset?.(src)
  if (url !== undefined) scene.url = url
  if (isObject(raw) && raw.closest !== undefined) {
    if (typeof raw.closest !== 'number' || !(raw.closest > 0) || raw.closest > 1) {
      throw new DeckError(`${where}: "scene.closest" must be a number above 0 and no more than 1`)
    }
    scene.closest = raw.closest
  }
  if (isObject(raw) && raw.alone !== undefined) {
    if (typeof raw.alone !== 'boolean') throw new DeckError(`${where}: "scene.alone" must be true or false`)
    if (raw.alone) scene.alone = true
  }
  if (isObject(raw) && raw.frame !== undefined) scene.frame = readFrame(raw.frame, items, where)
  return scene
}

/**
 * `scene.frame` names the meshes the view is fitted to: a list of mesh names,
 * or "targets" for every mesh the set's items ask about.
 */
function readFrame(raw: unknown, items: Item[], where: string): string[] {
  if (raw === 'targets') {
    const targets = items.flatMap((item) => (item.prompt.type === 'model3d' ? item.prompt.targets : []))
    return [...new Set(targets)]
  }
  if (!Array.isArray(raw) || raw.length === 0 || !raw.every((name) => typeof name === 'string' && name !== '')) {
    throw new DeckError(`${where}: "scene.frame" must be "targets" or a list of mesh names`)
  }
  return [...new Set(raw as string[])]
}

/**
 * `lookalikes` in deck.json is a list of groups of item ids whose prompts are
 * near twins. Each item in a group is told about the others.
 */
function linkLookalikes(raw: unknown, items: Item[], where: string): void {
  if (raw === undefined) return
  if (!Array.isArray(raw)) throw new DeckError(`${where}: "lookalikes" must be a list of groups of item ids`)
  const byId = new Map(items.map((item) => [item.id, item]))
  for (const group of raw) {
    if (!Array.isArray(group) || group.length < 2) {
      throw new DeckError(`${where}: each group in "lookalikes" must list at least two item ids`)
    }
    for (const id of group) {
      const item = typeof id === 'string' ? byId.get(id) : undefined
      if (!item) throw new DeckError(`${where}: "lookalikes" names ${JSON.stringify(id)}, which is not an item`)
      const others = group.filter((other) => other !== id) as string[]
      item.lookalikes = [...new Set([...(item.lookalikes ?? []), ...others])]
    }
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

function readItems(raw: Json, rawItems: unknown, where: string, fault: (message: string) => void): Item[] {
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
  const list = rawItems === undefined ? raw.items : rawItems
  if (!Array.isArray(list)) {
    throw new DeckError(`${where}: needs "items" (a list, here or in items.json) or "generate"`)
  }
  return list.flatMap((entry, index) => {
    try {
      return [parseItem(entry, `${where}, item ${index + 1}`)]
    } catch (error) {
      if (!(error instanceof DeckError)) throw error
      fault(error.message)
      return []
    }
  })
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
  if (type === 'model3d') return parseModelPrompt(raw, where)
  if (type !== 'text' && type !== 'latex' && type !== 'image') {
    throw new DeckError(`${where}: unknown prompt type ${JSON.stringify(type)}. Known types: ${PROMPT_TYPES.join(', ')}`)
  }
  const src = requireString(raw.src, where, 'prompt.src')
  if (type === 'image' && !isPathInsideSet(src)) {
    throw new DeckError(`${where}: image "${src}" must be a path inside the set's folder, such as img/name.svg`)
  }
  return { type, src }
}

function parseModelPrompt(raw: Json, where: string): Prompt {
  const targets = raw.targets
  if (!Array.isArray(targets) || targets.length === 0 || targets.some((name) => typeof name !== 'string' || name === '')) {
    throw new DeckError(`${where}: a model3d prompt needs "targets", a list of mesh names in the scene`)
  }
  if (raw.views === undefined) return { type: 'model3d', targets: targets as string[] }
  const views = raw.views
  const known = (view: unknown): view is ModelView => (MODEL_VIEWS as readonly unknown[]).includes(view)
  if (!Array.isArray(views) || views.length === 0 || views.length > 2 || !views.every(known)) {
    throw new DeckError(`${where}: "views" must list one or two of: ${MODEL_VIEWS.join(', ')}`)
  }
  return { type: 'model3d', targets: targets as string[], views }
}

/** Forward slashes only, no drive or scheme, no blank names and no stepping out with `..`. */
export function isPathInsideSet(path: string): boolean {
  if (path.startsWith('/') || path.includes('\\') || path.includes(':')) return false
  return path.split('/').every((part) => part.trim() !== '' && part !== '.' && part !== '..')
}

/** Every product from `from` × `from` to `to` × `to`, one table after another. */
function timesTables(options: Json, where: string): Item[] {
  const from = options.from === undefined ? 2 : options.from
  const to = options.to === undefined ? 12 : options.to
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

/** One of a field's allowed values. Left out, it is the first of them. */
function oneOf<const T extends string>(value: unknown, allowed: readonly T[], where: string, field: string): T {
  if (value === undefined) return allowed[0]
  if (!allowed.includes(value as T)) {
    throw new DeckError(`${where}: "${field}" must be ${allowed.map((option) => `"${option}"`).join(' or ')}`)
  }
  return value as T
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
