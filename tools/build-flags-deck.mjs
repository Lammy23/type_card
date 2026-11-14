// Builds decks/flags from the Anki deck "Country Flags of the World".
//
//   node tools/build-flags-deck.mjs [path/to/deck.apkg]
//
// The Anki deck gives each flag as an SVG named by ISO code and a name on the
// back. This script adds what a typed answer needs on top of that: the other
// names people use, which flags are near twins, and which are shared.
// It needs nothing beyond Node 24: the zip, zstd and SQLite readers are built in.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { inflateRawSync, zstdDecompressSync } from 'node:zlib'
import { withSvgSize } from '../src/core/svg.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(
  process.argv[2] ?? join(root, 'anki_decks_playground', 'Geography__Imported__Country Flags of the World.apkg'),
)
const out = join(root, 'decks', 'flags')

// ---- what the Anki deck does not say --------------------------------------

/**
 * Flags that are not one of the 195 countries (193 UN members, Vatican City
 * and Palestine). They are taught after the countries.
 */
const TERRITORIES = new Set(
  `ax as ai aq aw bm io vg bq ky cx cc ck cw gb-eng fk fo gf pf tf gi gl gp gu gg hk im je xk mo mq yt ms nc nu
   nf gb-nir mp pn pr re bl sh pm gb-sct sx gs tw tk tc vi gb-wls wf eh`.split(/\s+/),
)

/** Other names that should be accepted, by ISO code. */
const ALIASES = {
  ax: ['Åland Islands'],
  bs: ['Bahamas'],
  ba: ['Bosnia'],
  io: ['BIOT', 'Chagos Islands'],
  vg: ['BVI'],
  bn: ['Brunei Darussalam'],
  cv: ['Cabo Verde'],
  bq: ['Bonaire, Sint Eustatius and Saba', 'BES Islands'],
  cf: ['CAR'],
  cc: ['Cocos Islands', 'Keeling Islands'],
  cz: ['Czech Republic'],
  cd: ['Democratic Republic of the Congo', 'Congo-Kinshasa', 'DRC'],
  sz: ['Swaziland'],
  fk: ['Falklands'],
  fo: ['Faroes'],
  fm: ['Micronesia'],
  tf: ['French Southern Territories'],
  gm: ['Gambia'],
  ci: ["Côte d'Ivoire"],
  la: ['Lao PDR'],
  mo: ['Macao'],
  mm: ['Burma'],
  nl: ['The Netherlands', 'Holland'],
  kp: ['DPRK'],
  mk: ['Macedonia'],
  mp: ['Northern Marianas'],
  ps: ['State of Palestine'],
  pg: ['PNG'],
  ph: ['The Philippines'],
  pn: ['Pitcairn'],
  cg: ['Congo', 'Congo-Brazzaville'],
  ru: ['Russian Federation'],
  bl: ['St Barts', 'Saint Barts'],
  sh: ['Saint Helena'],
  kn: ['Saint Kitts'],
  vc: ['Saint Vincent'],
  gs: ['South Georgia'],
  kr: ['Republic of Korea'],
  tl: ['East Timor'],
  tr: ['Türkiye'],
  tc: ['Turks and Caicos'],
  ae: ['UAE'],
  gb: ['UK', 'Great Britain', 'Britain'],
  us: ['USA', 'United States of America', 'US', 'America'],
  vi: ['US Virgin Islands', 'USVI'],
  va: ['Vatican', 'Holy See'],
  eh: ['Sahrawi Arab Democratic Republic'],
}

/**
 * Flags that are near twins. In the app each is shown beside the others, so
 * the difference can be seen instead of guessed. Each code gets the line that
 * says what to look for.
 */
const LOOKALIKES = [
  {
    td: "Chad's blue is the darker of the two. Romania's is a brighter cobalt.",
    ro: "Romania's blue is the brighter of the two. Chad's is a dark indigo.",
  },
  {
    id: "Indonesia's flag is the longer one, 2:3. Monaco's is 4:5.",
    mc: "Monaco's flag is the squarer one, 4:5. Indonesia's is 2:3.",
  },
  {
    nl: 'The Netherlands has the darker blue and the shorter flag, 2:3. Luxembourg is sky blue and 3:5.',
    lu: 'Luxembourg has the sky blue and the longer flag, 3:5. The Netherlands is dark blue and 2:3.',
  },
]

// ---- reading the .apkg ----------------------------------------------------

/** The files in a zip archive, by name. Enough of the format for an .apkg. */
function readZip(buffer) {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (end < 0) throw new Error('not a zip file')
  const count = buffer.readUInt16LE(end + 10)
  let at = buffer.readUInt32LE(end + 16)
  const files = new Map()
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('bad zip directory')
    const method = buffer.readUInt16LE(at + 10)
    const size = buffer.readUInt32LE(at + 20)
    const nameLength = buffer.readUInt16LE(at + 28)
    const extraLength = buffer.readUInt16LE(at + 30)
    const commentLength = buffer.readUInt16LE(at + 32)
    const local = buffer.readUInt32LE(at + 42)
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength)
    const dataStart = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28)
    const raw = buffer.subarray(dataStart, dataStart + size)
    if (method !== 0 && method !== 8) throw new Error(`unsupported zip method ${method} for ${name}`)
    files.set(name, method === 8 ? inflateRawSync(raw) : raw)
    at += 46 + nameLength + extraLength + commentLength
  }
  return files
}

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
const unzstd = (data) => (data.subarray(0, 4).equals(ZSTD_MAGIC) ? zstdDecompressSync(data) : data)

/** Media names in order, from Anki's protobuf list: entries = 1 { name = 1 }. */
function mediaNames(buffer) {
  const varint = (at) => {
    let value = 0
    let shift = 0
    for (;;) {
      const byte = buffer[at++]
      value |= (byte & 0x7f) << shift
      if (!(byte & 0x80)) return [value, at]
      shift += 7
    }
  }
  const names = []
  let at = 0
  while (at < buffer.length) {
    const [key, afterKey] = varint(at)
    const [length, start] = varint(afterKey)
    if (key !== ((1 << 3) | 2)) throw new Error('unexpected media list entry')
    const [nameKey, afterNameKey] = varint(start)
    const [nameLength, nameStart] = varint(afterNameKey)
    if (nameKey !== ((1 << 3) | 2)) throw new Error('unexpected media entry field')
    names.push(buffer.toString('utf8', nameStart, nameStart + nameLength))
    at = start + length
  }
  return names
}

function readNotes(collection) {
  const dir = mkdtempSync(join(tmpdir(), 'typecard-anki-'))
  try {
    const file = join(dir, 'collection.sqlite')
    writeFileSync(file, collection)
    const db = new DatabaseSync(file, { readOnly: true })
    const rows = db.prepare('select flds from notes order by id').all()
    db.close()
    return rows.map((row) => String(row.flds).split('\x1f'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// ---- building the set -----------------------------------------------------

const unique = (list) => [...new Set(list)]

/** Spellings a person would reasonably type for a name. */
function variants(name) {
  const forms = [name]
  if (/^The /.test(name)) forms.push(name.replace(/^The /, ''))
  for (const form of [...forms]) {
    if (/\bSaint\b/.test(form)) forms.push(form.replace(/\bSaint\b/g, 'St'))
  }
  for (const form of [...forms]) {
    if (/ and /.test(form)) forms.push(form.replace(/ and /g, ' & '))
  }
  return forms
}

const joinNames = (names) =>
  names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

const zip = readZip(readFileSync(source))
const names = mediaNames(unzstd(zip.get('media')))
const notes = readNotes(unzstd(zip.get('collection.anki21b')))

const explainByCode = Object.assign({}, ...LOOKALIKES)
const items = notes.map(([front, back]) => {
  const file = /src="([a-z-]+\.svg)"/.exec(front)?.[1]
  if (!file) throw new Error(`no flag image in note: ${front}`)
  const code = file.replace(/\.svg$/, '')

  // "Norway / Bouvet Island / Svalbard and Jan Mayen": one flag, several places.
  const [name, ...sharedWith] = back.split(' / ').map((part) => part.trim())
  const answers = unique([name, ...(ALIASES[code] ?? []), ...sharedWith].flatMap(variants))

  const item = { id: code, answers, prompt: { type: 'image', src: `img/${file}` } }
  const notesFor = []
  if (sharedWith.length) notesFor.push(`Also the flag of ${joinNames(sharedWith)}.`)
  if (explainByCode[code]) notesFor.push(explainByCode[code])
  if (notesFor.length) item.explain = notesFor.join(' ')
  item.group = TERRITORIES.has(code) ? 2 : 1
  return item
})

// Countries first, then territories. The Anki deck is already alphabetical.
items.sort((a, b) => a.group - b.group)

const codes = new Set(items.map((item) => item.id))
for (const code of [...TERRITORIES, ...Object.keys(ALIASES), ...Object.keys(explainByCode)]) {
  if (!codes.has(code)) throw new Error(`"${code}" is in this script's tables but not in the Anki deck`)
}

const deck = {
  id: 'flags',
  name: 'Flags of the world',
  description: `${items.filter((item) => item.group === 1).length} countries, then ${
    items.filter((item) => item.group === 2).length
  } territories and other flags.`,
  source: 'Converted from the Anki deck "Country Flags of the World" by tools/build-flags-deck.mjs.',
  lookalikes: LOOKALIKES.map((group) => Object.keys(group)),
}

// Every flag leaves here with a width, height and viewBox. A few arrive with
// only a viewBox, which has proportions and no size, and the app once drew
// those 0 by 0. Everything is checked before the old set is removed, so an
// SVG that cannot be sized stops the build with the set still in place.
let bytes = 0
const images = names.map((name, index) => {
  if (!/^[a-z]{2}(-[a-z]{3})?\.svg$/.test(name)) throw new Error(`unexpected media file ${name}`)
  try {
    const svg = withSvgSize(unzstd(zip.get(String(index))).toString('utf8'))
    bytes += Buffer.byteLength(svg)
    return { name, svg }
  } catch (error) {
    throw new Error(`${name}: ${error.message}`)
  }
})
for (const item of items) {
  if (!names.includes(item.prompt.src.replace(/^img\//, ''))) throw new Error(`no image file for "${item.id}"`)
}

rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'img'), { recursive: true })
writeFileSync(join(out, 'deck.json'), `${JSON.stringify(deck, null, 2)}\n`)
writeFileSync(
  join(out, 'items.json'),
  `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`,
)
for (const { name, svg } of images) writeFileSync(join(out, 'img', name), svg)

console.log(
  `Wrote ${items.length} flags (${(bytes / 1e6).toFixed(1)} MB of SVG) to ${out}: ` +
    `${items.filter((item) => item.group === 1).length} countries, ${
      items.filter((item) => item.group === 2).length
    } others.`,
)
