import { inspectDeck } from './deck.ts'
import { editDistance } from '../answers/distance.ts'
import { normalizer } from '../answers/fold.ts'
import { CARD_FIELDS, DECK_FIELDS, GENERATE_FIELDS, ITEM_FIELDS, PROMPT_KINDS, SCENE_FIELDS, namesOf } from '../format/format.ts'
import { spellings } from '../answers/spelling.ts'
import { svgSizeProblem } from './svg.ts'
import type { Deck, Item, Prompt } from './types.ts'

/**
 * Checks a set the way the app will read it, and says what is wrong in words.
 *
 * An `error` is something the app cannot use: the set will not load, or a
 * card will have nothing on it. A `warning` loads but is probably a mistake.
 * A `note` is a fact about the set worth knowing, with nothing to fix.
 */
export type Level = 'error' | 'warning' | 'note'

/** Everything the checker looks for. The format reference lists these as they are written here. */
export const CHECKS = {
  json: { level: 'error', about: 'deck.json or items.json is not valid JSON.' },
  load: {
    level: 'error',
    about:
      'The app cannot load the set: a field is missing or of the wrong kind, two items share an id, an answer has nothing to type in it, `lookalikes` names an item that is not there, a 3D prompt has no scene, or a card names a field that `fields` does not have.',
  },
  'same-id': { level: 'error', about: 'Two sets in the vault have the same id. Only one of them would be loaded.' },
  'picture-missing': { level: 'error', about: 'An image prompt names a file that is not in the set\'s folder. Capitals count.' },
  'picture-size': { level: 'error', about: 'An SVG picture has no `width`, `height` or `viewBox` on its `<svg>` tag, so it has no size to be drawn at.' },
  'scene-missing': { level: 'error', about: 'The file named by `scene` is not in the set\'s folder.' },
  'scene-unreadable': { level: 'error', about: 'The file named by `scene` is not a GLB file.' },
  'scene-part': { level: 'error', about: 'A 3D prompt, or `scene.frame`, names a mesh that is not in the scene.' },
  'unknown-field': {
    level: 'warning',
    about: 'A field the app does not read, which is usually a misspelling: `explanation` for `explain`, `answer` for `answers`.',
  },
  'items-ignored': { level: 'warning', about: 'Items are given in two places, and one of them is not read.' },
  'no-source': { level: 'warning', about: 'deck.json has no `source`, so whoever checks the set cannot tell where its facts came from.' },
  'same-prompt': {
    level: 'warning',
    about:
      'Two items show exactly the same prompt, so nothing on the card says which answer is wanted. In a set of records, two kinds of card that show the same field need a different `ask` each.',
  },
  'card-unused': {
    level: 'warning',
    about: 'In a set of records, a kind of card that no record has both fields for, a record that makes no card at all, or a field that no card uses.',
  },
  'answer-spacing': { level: 'warning', about: 'An answer begins or ends with a space, or has two spaces together.' },
  'answer-twice': {
    level: 'warning',
    about:
      'An item lists an answer that is already accepted because of another: the same words in other capitals, or a short spelling the app adds itself, such as St for Saint.',
  },
  'picture-kind': { level: 'warning', about: 'A picture is not an SVG, PNG, JPEG, WebP, GIF or AVIF file by its name.' },
  'latex-braces': { level: 'warning', about: 'A LaTeX prompt opens more braces than it closes, or closes more than it opens.' },
  'shared-answer': {
    level: 'note',
    about:
      'An answer is accepted by more than one item. That is allowed. Typing it can then never be counted as a mix-up between those items. In a set of records only items of the same kind of card are compared.',
  },
  'answer-begins': {
    level: 'note',
    about:
      'An answer begins another item\'s answer, as Niger begins Nigeria. That is allowed. The app waits for Enter or a short pause before it accepts the shorter one.',
  },
} as const satisfies Record<string, { level: Level; about: string }>

export type CheckCode = keyof typeof CHECKS

export interface Finding {
  level: Level
  code: CheckCode
  message: string
  /** The id of the item it is about, when it is about one. */
  item?: string
}

/** The files of one set, however they are reached. Paths are inside the set's folder, with forward slashes. */
export interface SetFiles {
  /** A file's text, or null when there is no such file. The name must match exactly, capitals included. */
  text(relative: string): string | null
  /** A file's bytes, or null when there is no such file. */
  bytes(relative: string): Uint8Array | null
}

export interface SetReport {
  /** The set's folder name. */
  folder: string
  /** Null when the set could not be read far enough to tell. */
  id: string | null
  name: string | null
  items: number | null
  /** How many records the items were made from. Null for a set that is a plain list of items. */
  records: number | null
  findings: Finding[]
}

const PICTURE_KINDS = ['svg', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']
/** How many examples a finding that covers many items names before it says "and N more". */
const SHOWN = 4

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const find = (code: CheckCode, message: string, item?: string): Finding => ({
  level: CHECKS[code].level,
  code,
  message,
  ...(item === undefined ? {} : { item }),
})

/** Check one set's folder. */
export function checkSet(folder: string, files: SetFiles): SetReport {
  const report: SetReport = { folder, id: null, name: null, items: null, records: null, findings: [] }
  const add = (code: CheckCode, message: string, item?: string) => report.findings.push(find(code, message, item))

  const deckText = files.text('deck.json')
  if (deckText === null) {
    add('load', 'there is no deck.json in the folder')
    return report
  }
  const read = (text: string, file: string): { value: unknown } | null => {
    try {
      return { value: JSON.parse(text) }
    } catch (error) {
      add('json', `${file} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
      return null
    }
  }
  const rawDeck = read(deckText, 'deck.json')
  const itemsText = files.text('items.json')
  const rawItems = itemsText === null ? null : read(itemsText, 'items.json')
  if (!rawDeck || (itemsText !== null && !rawItems)) return report

  if (isObject(rawDeck.value)) {
    if (typeof rawDeck.value.id === 'string') report.id = rawDeck.value.id
    if (typeof rawDeck.value.name === 'string') report.name = rawDeck.value.name
  }
  report.findings.push(...unknownFields(rawDeck.value, rawItems?.value))

  const { deck, problems } = inspectDeck(rawDeck.value, rawItems?.value)
  for (const problem of problems) add('load', problem)
  if (!deck) return order(report)
  report.items = deck.items.length
  if (deck.records) report.records = deck.records.length

  const generated = isObject(rawDeck.value) && rawDeck.value.generate !== undefined
  report.findings.push(...fileFindings(deck, files), ...contentFindings(deck, generated))
  return order(report)
}

/** Check every set of a vault, and that no two of them share an id. */
export function checkVault(sets: readonly { folder: string; files: SetFiles }[]): SetReport[] {
  const reports = sets.map((set) => checkSet(set.folder, set.files))
  const first = new Map<string, string>()
  for (const report of reports) {
    if (report.id === null) continue
    const other = first.get(report.id)
    if (other === undefined) first.set(report.id, report.folder)
    else {
      report.findings.push(find('same-id', `its id "${report.id}" is also the id of the set in ${other}. Every set in a vault needs its own`))
      order(report)
    }
  }
  return reports
}

const RANK: Record<Level, number> = { error: 0, warning: 1, note: 2 }
function order(report: SetReport): SetReport {
  // A stable sort: findings of one level stay in the order they were found.
  report.findings.sort((a, b) => RANK[a.level] - RANK[b.level])
  return report
}

/** What is wrong with the files a set points at: its pictures and its 3D scene. */
function fileFindings(deck: Deck, files: SetFiles): Finding[] {
  const found: Finding[] = []
  const checked = new Set<string>()
  for (const item of deck.items) {
    if (item.prompt.type !== 'image') continue
    const src = item.prompt.src
    const kind = src.includes('.') ? src.slice(src.lastIndexOf('.') + 1).toLowerCase() : ''
    if (!PICTURE_KINDS.includes(kind)) {
      found.push(find('picture-kind', `item "${item.id}": ${src} does not look like a picture the app can show. Use SVG, PNG, JPEG or WebP`, item.id))
    }
    if (checked.has(src)) continue
    checked.add(src)
    if (kind === 'svg') {
      const svg = files.text(src)
      if (svg === null) found.push(missingPicture(item, src))
      else {
        const problem = svgSizeProblem(svg)
        if (problem) {
          found.push(find('picture-size', `item "${item.id}": ${src} cannot be sized: ${problem}. Give the <svg> tag a width, a height and a viewBox`, item.id))
        }
      }
    } else if (files.bytes(src) === null) found.push(missingPicture(item, src))
  }

  if (deck.scene) found.push(...sceneFindings(deck, files))
  return found
}

function missingPicture(item: Item, src: string): Finding {
  return find('picture-missing', `item "${item.id}": there is no file ${src} in the set's folder. The name must match exactly, capitals included`, item.id)
}

function sceneFindings(deck: Deck, files: SetFiles): Finding[] {
  const src = deck.scene?.src ?? ''
  const glb = files.bytes(src)
  if (glb === null) return [find('scene-missing', `deck.json: there is no file ${src} in the set's folder, and the set's 3D prompts need it`)]
  let meshes: Set<string>
  try {
    meshes = sceneMeshes(glb)
  } catch (error) {
    return [find('scene-unreadable', `${src} cannot be read as a 3D scene: ${error instanceof Error ? error.message : String(error)}`)]
  }

  const found: Finding[] = []
  const nearest = (name: string) => {
    const close = suggest(name, [...meshes])
    return close ? `. Did you mean "${close}"?` : `. The scene has ${meshes.size} ${meshes.size === 1 ? 'mesh' : 'meshes'}: ${sample([...meshes].sort().map((mesh) => `"${mesh}"`), 12)}`
  }
  for (const item of deck.items) {
    if (item.prompt.type !== 'model3d') continue
    for (const target of item.prompt.targets) {
      if (!meshes.has(target)) found.push(find('scene-part', `item "${item.id}": "${target}" is not a mesh in ${src}${nearest(target)}`, item.id))
    }
  }
  const targets = new Set(deck.items.flatMap((item) => (item.prompt.type === 'model3d' ? item.prompt.targets : [])))
  for (const name of deck.scene?.frame ?? []) {
    // A name that is also a target has been reported once already.
    if (!meshes.has(name) && !targets.has(name)) found.push(find('scene-part', `deck.json: "scene.frame" names "${name}", which is not a mesh in ${src}${nearest(name)}`))
  }
  return found
}

/**
 * The names of the meshes in a GLB file. A GLB is a 12-byte header, then a
 * chunk of JSON that names every node. Throws when the bytes are not one.
 */
export function sceneMeshes(glb: Uint8Array): Set<string> {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  // "glTF", and the chunk type "JSON", as little-endian numbers.
  if (glb.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) throw new Error('it does not begin with "glTF", so it is not a GLB file')
  const length = view.getUint32(12, true)
  if (view.getUint32(16, true) !== 0x4e4f534a || 20 + length > glb.byteLength) throw new Error('its first chunk is not the JSON a GLB file starts with')
  let json: unknown
  try {
    json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length)))
  } catch {
    throw new Error('the JSON at its start cannot be read')
  }
  const nodes = isObject(json) && Array.isArray(json.nodes) ? json.nodes : []
  const names = new Set<string>()
  for (const node of nodes) if (isObject(node) && node.mesh !== undefined && typeof node.name === 'string') names.add(node.name)
  return names
}

/**
 * What can be said about a set from its items alone, with no files to look
 * at. The app shows these when a set is checked before it is approved.
 * `generated` is true for a set built by a rule, which has no list to fix.
 */
export function contentFindings(deck: Deck, generated = false): Finding[] {
  const found: Finding[] = []
  const normalize = normalizer(deck.fold)

  if (!generated && !deck.source?.trim()) {
    found.push(find('no-source', 'deck.json: there is no "source". Say where the facts came from, so whoever checks the set can verify them'))
  }

  // Each item's accepted answers as the app compares them, short spellings included.
  const keysOf = new Map<Item, string[]>()
  for (const item of deck.items) {
    const accepted = new Set<string>()
    for (const answer of item.answers) {
      if (!generated && answer !== answer.trim().replace(/\s+/g, ' ')) {
        found.push(find('answer-spacing', `item "${item.id}": the answer ${JSON.stringify(answer)} has a space at an end, or two together`, item.id))
      }
      const key = normalize(answer)
      if (!generated && accepted.has(key)) {
        found.push(find('answer-twice', `item "${item.id}": the answer "${answer}" is already accepted because of an answer before it, so it can be left out`, item.id))
      }
      for (const form of spellings(answer)) accepted.add(normalize(form))
    }
    accepted.delete('')
    keysOf.set(item, [...accepted])

    if (item.prompt.type === 'latex') {
      const depth = braceDepth(item.prompt.src)
      if (depth !== 0) {
        found.push(find('latex-braces', `item "${item.id}": the LaTeX has ${depth > 0 ? 'a { that is never closed' : 'a } that was never opened'}`, item.id))
      }
    }
  }

  if (!generated) {
    found.push(...samePrompts(deck))
    found.push(...unusedParts(deck))
  }

  // In a set of records, answers are only ever compared within one kind of card.
  const pools = new Map<string | undefined, Map<string, Item[]>>()
  for (const [item, keys] of keysOf) {
    const owners = pools.get(item.card) ?? new Map<string, Item[]>()
    pools.set(item.card, owners)
    for (const key of keys) owners.set(key, [...(owners.get(key) ?? []), item])
  }
  const shared = [...pools.values()].flatMap((owners) => [...owners].filter(([, items]) => items.length > 1))
  if (shared.length > 0) {
    const examples = shared.map(([key, items]) => `"${key}" (${items.map((item) => item.id).join(', ')})`)
    found.push(find('shared-answer', `${count(shared.length, 'answer is', 'answers are')} accepted by more than one item: ${sample(examples, SHOWN)}`))
  }

  const begins: string[] = []
  for (const owners of pools.values()) {
    // Sorted, an answer sits just before the ones it begins.
    const sorted = [...owners.keys()].sort()
    for (let index = 0; index < sorted.length; index++) {
      const short = sorted[index]
      for (let next = index + 1; next < sorted.length && sorted[next].startsWith(short); next++) {
        const long = sorted[next]
        const apart = owners.get(short)?.some((item) => !owners.get(long)?.includes(item))
        if (apart) {
          begins.push(`"${short}" begins "${long}"`)
          break
        }
      }
    }
  }
  if (begins.length > 0) {
    found.push(find('answer-begins', `${count(begins.length, 'answer begins', 'answers begin')} another item's answer, so the app waits a moment before accepting ${begins.length === 1 ? 'it' : 'them'}: ${sample(begins, SHOWN)}`))
  }
  return found
}

/** Items that look the same on the card: the same prompt, and the same words saying what is wanted. */
function samePrompts(deck: Deck): Finding[] {
  const found: Finding[] = []
  const shown = new Map<string, Item>()
  // Two kinds of card that show one field collide on every record. Say it once for the pair.
  const kinds = new Set<string>()
  for (const item of deck.items) {
    const key = JSON.stringify([promptKey(item.prompt), item.ask ?? null])
    const other = shown.get(key)
    if (!other) {
      shown.set(key, item)
    } else if (item.card !== undefined && other.card !== undefined && item.card !== other.card) {
      const pair = `${other.card}:${item.card}`
      if (kinds.has(pair)) continue
      kinds.add(pair)
      found.push(find('same-prompt', `cards "${other.card}" and "${item.card}" show the same field and say the same about what is wanted, so nothing on the card says which is being asked. Give each a different "ask"`))
    } else {
      found.push(find('same-prompt', `items "${other.id}" and "${item.id}" show the same prompt (${describePrompt(item.prompt)}), so nothing on the card says which is wanted`, item.id))
    }
  }
  return found
}

/** In a set of records: a kind of card, a record or a field that nothing comes of. */
function unusedParts(deck: Deck): Finding[] {
  if (!deck.cards || !deck.records) return []
  const found: Finding[] = []
  const made = new Set(deck.items.map((item) => item.card))
  for (const card of deck.cards) {
    if (!made.has(card.id)) found.push(find('card-unused', `card "${card.id}": no record has both "${card.show}" and "${card.type}", so it makes no items`))
  }
  const used = new Set(deck.items.map((item) => item.record))
  const idle = deck.records.filter((record) => !used.has(record.id)).map((record) => `"${record.id}"`)
  if (idle.length > 0) {
    found.push(find('card-unused', `${count(idle.length, 'record makes', 'records make')} no card, for want of the fields the cards need: ${sample(idle, SHOWN)}`))
  }
  return found
}

function promptKey(prompt: Prompt): string {
  if (prompt.type === 'model3d') return JSON.stringify([prompt.type, [...prompt.targets].sort(), prompt.views ?? null])
  return JSON.stringify([prompt.type, prompt.src])
}

function describePrompt(prompt: Prompt): string {
  if (prompt.type === 'model3d') return `the 3D ${prompt.targets.length === 1 ? 'part' : 'parts'} ${prompt.targets.join(', ')}`
  if (prompt.type === 'image') return `the picture ${prompt.src}`
  return `${prompt.type === 'latex' ? 'the formula' : 'the text'} ${JSON.stringify(prompt.src)}`
}

/** Opening braces less closing ones, leaving out the escaped `\{` and `\}`. */
function braceDepth(latex: string): number {
  let depth = 0
  for (let index = 0; index < latex.length; index++) {
    if (latex[index] === '\\') index++
    else if (latex[index] === '{') depth++
    else if (latex[index] === '}') {
      depth--
      if (depth < 0) return depth
    }
  }
  return depth
}

/** Fields the app does not read, wherever in the set's two files they are. */
function unknownFields(rawDeck: unknown, rawItems: unknown): Finding[] {
  if (!isObject(rawDeck)) return []
  const found: Finding[] = []
  const look = (value: Json, known: string[], where: string, item?: string) => {
    for (const name of Object.keys(value)) {
      if (known.includes(name)) continue
      const close = suggest(name, known)
      found.push(find('unknown-field', `${where}: the app does not read "${name}"${close ? `. Did you mean "${close}"?` : `. The fields it reads here are: ${known.filter((field) => field !== '$schema').join(', ')}`}`, item))
    }
  }

  look(rawDeck, namesOf(DECK_FIELDS), 'deck.json')
  if (isObject(rawDeck.scene)) look(rawDeck.scene, namesOf(SCENE_FIELDS), 'deck.json, "scene"')
  if (isObject(rawDeck.generate)) look(rawDeck.generate, namesOf(GENERATE_FIELDS), 'deck.json, "generate"')

  if (rawDeck.generate !== undefined && (rawItems !== undefined || rawDeck.items !== undefined)) {
    found.push(find('items-ignored', `deck.json has "generate", so the items in ${rawItems !== undefined ? 'items.json' : '"items"'} are not read. Remove one or the other`))
  } else if (rawItems !== undefined && rawDeck.items !== undefined) {
    found.push(find('items-ignored', 'the set has an items.json, so the "items" in deck.json are not read. Keep the items in one place'))
  }

  const list = rawDeck.generate !== undefined ? [] : rawItems !== undefined ? rawItems : rawDeck.items
  if (rawDeck.cards !== undefined || rawDeck.fields !== undefined) {
    // A set of records: each record may have its id and the fields that deck.json names.
    const fields = isObject(rawDeck.fields) ? Object.keys(rawDeck.fields) : []
    const used = new Set<string>()
    if (Array.isArray(rawDeck.cards)) {
      rawDeck.cards.forEach((card, index) => {
        if (!isObject(card)) return
        look(card, namesOf(CARD_FIELDS), typeof card.id === 'string' ? `deck.json, card "${card.id}"` : `deck.json, card ${index + 1}`)
        for (const name of ['show', 'type', 'clue', 'explain']) if (typeof card[name] === 'string') used.add(card[name])
      })
    }
    const idle = fields.filter((field) => !used.has(field))
    // A card that names a field that is not there is a slip in the name, and the loader says so.
    const slip = [...used].some((name) => !fields.includes(name))
    if (idle.length > 0 && !slip && Array.isArray(rawDeck.cards)) {
      found.push(find('card-unused', `deck.json: no card uses the ${idle.length === 1 ? 'field' : 'fields'} ${idle.map((field) => `"${field}"`).join(', ')}`))
    }
    if (!Array.isArray(list)) return found
    list.forEach((entry, index) => {
      if (!isObject(entry)) return
      const id = typeof entry.id === 'string' ? entry.id : undefined
      look(entry, ['id', ...fields], id === undefined ? `record ${index + 1}` : `record "${id}"`)
    })
    return found
  }
  if (!Array.isArray(list)) return found
  list.forEach((entry, index) => {
    if (!isObject(entry)) return
    const id = typeof entry.id === 'string' ? entry.id : undefined
    const where = id === undefined ? `item ${index + 1}` : `item "${id}"`
    look(entry, namesOf(ITEM_FIELDS), where, id)
    if (!isObject(entry.prompt)) return
    const kind = PROMPT_KINDS.find((candidate) => candidate.type === (entry.prompt as Json).type)
    if (kind) look(entry.prompt, namesOf(kind.fields), `${where}, "prompt"`, id)
  })
  return found
}

/**
 * Names other flashcard formats use for what a field here holds. Where a
 * name could mean one field of an item or another of a card type, both are
 * given, and the one that is known where the name was found is suggested.
 */
const OTHER_NAMES: Record<string, string | string[]> = {
  hint: 'clue',
  question: ['prompt', 'show'],
  front: ['prompt', 'show'],
  back: ['answers', 'type'],
  prompt: 'show',
  answer: 'type',
  answers: 'type',
  label: 'ask',
  title: 'name',
  note: 'explain',
  notes: 'explain',
  credit: 'source',
  attribution: 'source',
  license: 'source',
  licence: 'source',
  order: 'newOrder',
  text: 'src',
  value: 'src',
  file: 'src',
  path: 'src',
  url: 'src',
  mesh: 'targets',
  meshes: 'targets',
}

/** The known name a slip of the keyboard most likely meant, if one is close. */
function suggest(name: string, known: readonly string[]): string | null {
  const lower = name.toLowerCase()
  const other = [OTHER_NAMES[lower] ?? []].flat().find((candidate) => known.includes(candidate))
  if (other !== undefined) return other
  let best: string | null = null
  let bestDistance = Infinity
  for (const candidate of known) {
    const other = candidate.toLowerCase()
    // "answer" for "answers", "explanation" for "explain": they start the same way.
    let shared = 0
    while (shared < lower.length && shared < other.length && lower[shared] === other[shared]) shared++
    const alike = shared >= 4 && shared >= 0.7 * Math.min(lower.length, other.length)
    const distance = alike ? 1 : editDistance(lower, other)
    if (distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }
  return bestDistance <= Math.max(2, Math.floor(name.length / 4)) ? best : null
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function sample(examples: readonly string[], shown: number): string {
  const rest = examples.length - shown
  return rest > 0 ? `${examples.slice(0, shown).join(', ')} and ${rest} more` : examples.join(', ')
}

/** How many findings of each level a run of reports holds. */
export function tally(reports: readonly SetReport[]): Record<Level, number> {
  const totals: Record<Level, number> = { error: 0, warning: 0, note: 0 }
  for (const report of reports) for (const finding of report.findings) totals[finding.level]++
  return totals
}

/** The reports as a person reads them: one block for each set, and a line of totals. */
export function describeReports(reports: readonly SetReport[]): string {
  const lines: string[] = []
  for (const report of reports) {
    const size = report.items === null ? null : `${count(report.items, 'item', 'items')}${report.records === null ? '' : ` from ${count(report.records, 'record', 'records')}`}`
    const about = [report.name, size].filter(Boolean).join(', ')
    lines.push(about ? `${report.folder}: ${about}` : report.folder)
    if (report.findings.length === 0) lines.push('  ok')
    for (const finding of report.findings) lines.push(`  ${finding.level.padEnd(8)} ${finding.message}`)
    lines.push('')
  }
  const totals = tally(reports)
  const sets = count(reports.length, 'set', 'sets')
  const parts = [
    totals.error > 0 ? count(totals.error, 'error', 'errors') : null,
    totals.warning > 0 ? count(totals.warning, 'warning', 'warnings') : null,
    totals.note > 0 ? count(totals.note, 'note', 'notes') : null,
  ].filter(Boolean)
  lines.push(parts.length === 0 ? `${sets} checked. Nothing to report.` : `${sets} checked: ${parts.join(', ')}.`)
  if (totals.error > 0) lines.push('An error means the app cannot use the set as it is.')
  return lines.join('\n')
}
