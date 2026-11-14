// Builds decks/canada from the Anki deck "Provinces and Territories of Canada".
//
//   node tools/build-canada-deck.mjs [path/to/deck.apkg]
//
// The Anki deck has one note for each province and territory, with six fields,
// and six card types that ask about them. That is a set of records: the notes
// become records, written once, and the card types become `cards` in
// deck.json. It needs nothing beyond Node 24. The .apkg is read by tools/anki.mjs.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mediaNames, readNotes, readZip, unzstd } from './anki.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(
  process.argv[2] ?? join(root, 'anki_decks_playground', 'Geography__Imported__Provinces and Territories of Canada.apkg'),
)
const out = join(root, 'decks', 'canada')

// ---- what the Anki deck does not say --------------------------------------

/** Other names that should be accepted, by postal abbreviation. */
const OTHER_NAMES = {
  NL: ['Newfoundland'],
  PE: ['PEI'],
  NT: ['NWT'],
  YT: ['Yukon Territory'],
}

/** Other names for a capital, by postal abbreviation. */
const OTHER_CAPITALS = {
  QC: ['Quebec'],
}

/**
 * The kinds of card, in the order they are taught: where each one is, then
 * its capital both ways round, then its flag, its abbreviation and its arms.
 * The three that show a name or a capital say what they want. A picture needs
 * no words: a map, a flag and a shield cannot be taken for each other.
 */
const CARDS = [
  { id: 'map', name: 'On the map', show: 'map', type: 'name' },
  { id: 'capital', name: 'Capitals', show: 'name', type: 'capital', ask: 'Capital' },
  { id: 'of', name: 'Capital of', show: 'capital', type: 'name', ask: 'Is the capital of' },
  { id: 'flag', name: 'Flags', show: 'flag', type: 'name' },
  { id: 'abbr', name: 'Postal abbreviations', show: 'name', type: 'abbr', ask: 'Postal abbreviation' },
  { id: 'arms', name: 'Coats of arms', show: 'arms', type: 'name' },
]

// ---- building the set -----------------------------------------------------

const zip = readZip(readFileSync(source))
const names = mediaNames(unzstd(zip.get('media')))
const notes = readNotes(unzstd(zip.get('collection.anki21b')))

/** The file an Anki field shows: `<img src="ontario-map.png" />`. */
const fileIn = (html, what) => {
  const file = /src="([^"]+\.png)"/.exec(html)?.[1]
  if (!file || !names.includes(file)) throw new Error(`no ${what} picture in the note: ${html}`)
  return file
}

/** Pictures as they are called in the Anki deck, and as they are written into the set. */
const pictures = new Map()
const withList = (first, rest) => (rest?.length ? [first, ...rest] : first)

// The Anki deck's own order is kept: the provinces as they joined Confederation, then the territories.
const records = notes.map(([name, capital, abbr, map, arms, flag]) => {
  if (!/^[A-Z]{2}$/.test(abbr)) throw new Error(`unexpected postal abbreviation "${abbr}" for ${name}`)
  const id = abbr.toLowerCase()
  const picture = (html, what) => {
    const to = `img/${id}-${what}.png`
    pictures.set(fileIn(html, what), to)
    return to
  }
  return {
    id,
    name: withList(name, OTHER_NAMES[abbr]),
    capital: withList(capital, OTHER_CAPITALS[abbr]),
    abbr,
    map: picture(map, 'map'),
    flag: picture(flag, 'flag'),
    arms: picture(arms, 'arms'),
  }
})

const known = new Set(records.map((record) => record.abbr))
for (const abbr of [...Object.keys(OTHER_NAMES), ...Object.keys(OTHER_CAPITALS)]) {
  if (!known.has(abbr)) throw new Error(`"${abbr}" is in this script's tables but not in the Anki deck`)
}
if (pictures.size !== names.length) throw new Error(`the deck has ${names.length} pictures and the notes use ${pictures.size}`)

const deck = {
  id: 'canada',
  name: 'Provinces and territories of Canada',
  description: `The ${records.length} provinces and territories, each asked ${CARDS.length} ways: on the map, by capital both ways round, by flag, postal abbreviation and coat of arms.`,
  source: 'Converted from the Anki deck "Provinces and Territories of Canada" by tools/build-canada-deck.mjs. The pictures are that deck\'s.',
  fields: { name: 'text', capital: 'text', abbr: 'text', map: 'image', flag: 'image', arms: 'image' },
  cards: CARDS,
}

let bytes = 0
const files = names.map((name, index) => {
  const png = unzstd(zip.get(String(index)))
  // Every PNG begins with the same eight bytes.
  if (png.readUInt32BE(0) !== 0x89504e47) throw new Error(`${name} is not a PNG file`)
  bytes += png.length
  return { to: pictures.get(name), png }
})

rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'img'), { recursive: true })
writeFileSync(join(out, 'deck.json'), `${JSON.stringify(deck, null, 2)}\n`)
writeFileSync(join(out, 'items.json'), `[\n${records.map((record) => `  ${JSON.stringify(record)}`).join(',\n')}\n]\n`)
for (const { to, png } of files) writeFileSync(join(out, to), png)

console.log(`Wrote ${records.length} records and ${CARDS.length} kinds of card (${(bytes / 1e6).toFixed(1)} MB of pictures) to ${out}.`)
