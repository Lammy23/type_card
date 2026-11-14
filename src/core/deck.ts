import { normalizer } from './fold.ts'
import { MODEL_VIEWS, type Deck, type Item, type ModelView, type Prompt, type SceneFile } from './types.ts'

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

export interface ParseOptions {
  /** Turns an image path inside the set's folder into an address the app can load. */
  asset?: (relative: string) => string | undefined
}

/**
 * Turn the contents of deck.json, and of items.json if the set has one, into
 * a Deck. Throws a DeckError that says what is wrong and where.
 */
export function parseDeck(raw: unknown, rawItems?: unknown, options: ParseOptions = {}): Deck {
  if (!isObject(raw)) throw new DeckError('deck.json must hold an object')
  const id = requireString(raw.id, 'deck.json', 'id')
  const where = `deck "${id}"`

  const fold = optionalBoolean(raw.fold, where, 'fold') ?? true
  const mixups = raw.mixups ?? 'instant'
  if (mixups !== 'instant' && mixups !== 'enter') {
    throw new DeckError(`${where}: "mixups" must be "instant" or "enter"`)
  }
  const nearMiss = raw.nearMiss ?? 'hard'
  if (nearMiss !== 'hard' && nearMiss !== 'again') {
    throw new DeckError(`${where}: "nearMiss" must be "hard" or "again"`)
  }
  const lessonSize = raw.lessonSize ?? DEFAULT_LESSON_SIZE
  if (typeof lessonSize !== 'number' || !Number.isInteger(lessonSize) || lessonSize < 1) {
    throw new DeckError(`${where}: "lessonSize" must be a whole number of 1 or more`)
  }

  const newOrder = raw.newOrder ?? 'set'
  if (newOrder !== 'set' && newOrder !== 'random') {
    throw new DeckError(`${where}: "newOrder" must be "set" or "random"`)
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
    if (item.prompt.type === 'image') {
      const url = options.asset?.(item.prompt.src)
      if (url !== undefined) item.prompt.url = url
    }
  }
  linkLookalikes(raw.lookalikes, items, where)
  const scene = readScene(raw.scene, items, where, options)

  return {
    id,
    name: requireString(raw.name, where, 'name'),
    description: optionalString(raw.description, where, 'description') ?? '',
    fold,
    mixups,
    nearMiss,
    lessonSize,
    newOrder,
    ...(scene ? { scene } : {}),
    items,
  }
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
  if (type === 'model3d') return parseModelPrompt(raw, where)
  if (type !== 'text' && type !== 'latex' && type !== 'image') {
    throw new DeckError(`${where}: unknown prompt type ${JSON.stringify(type)}. Known types: text, latex, image, model3d`)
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

/** Forward slashes only, no drive or scheme, and no stepping out with `..`. */
function isPathInsideSet(path: string): boolean {
  if (path.startsWith('/') || path.includes('\\') || path.includes(':')) return false
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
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
