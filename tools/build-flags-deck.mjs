// Builds decks/flags from the Anki deck "Country Flags of the World".
//
//   node tools/build-flags-deck.mjs [path/to/deck.apkg]
//
// The Anki deck gives each flag as an SVG named by ISO code and a name on the
// back. This script adds what a typed answer needs on top of that: the other
// names people use, which flags are near twins, and which are shared.
// It needs nothing beyond Node 24. The .apkg is read by tools/anki.mjs.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withSvgSize } from '../src/core/sets/svg.ts'
import { mediaNames, readNotes, readZip, unzstd } from './anki.mjs'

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

/**
 * The order the flags are taught in: the ones most people already half know
 * first, then steadily less familiar ones, so the first lessons are easy wins
 * and the hard flags come once the habit is there. Alpha testers asked for
 * this. It is a judgement, in bands, and the order inside a band means little.
 * Every flag must be listed: the build stops if one is missing.
 */
const FAMILIAR_FIRST = `
  us gb ca fr de it es jp cn br in au mx ru kr ch se nl gr tr ar za eg ie pt
  no dk fi be at pl ua il sa ae nz jm cu cl co pe ng ke th vn id ph pk sg my ir iq kp cz hu
  is ro bg hr rs sk si ee lv lt by lu mc va ma dz tn et gh ve uy ec bo py pa cr do ht bd lk np af kz qa lb sy jo
  cy mt al ba mk me md ge am az uz mn mm kh la kw bh om ye ly sd so tz ug zw zm ao mz cm ci sn ml cd mg na bw rw
  gt hn sv ni bs bb tt fj pg bt mv ps
  ad li sm tm tj kg bn tl ss er dj bi mw ls sz ga cg gq cf td ne bf bj tg gn gw sl lr gm mr cv st km sc mu
  bz gy sr ag dm gd kn lc vc ws to tv ki nr pw fm mh sb vu

  gb-eng gb-sct gb-wls gb-nir hk tw pr gl xk mo aq gi bm ky fo gu vi aw cw pf nc im je gg fk
  as mp vg ai tc ms sx bq bl gp mq gf re yt pm wf ck nu tk pn nf cx cc io sh gs tf ax eh
`
  .trim()
  .split(/\s+/)

/** Other names that should be accepted, by ISO code. */
const ALIASES = {
  ax: ['Åland Islands'],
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
  bl: ['Saint Barts'],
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

// ---- building the set -----------------------------------------------------

const unique = (list) => [...new Set(list)]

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
  // St for Saint, & for and and a leading The left out are not written here:
  // the app's short-spelling rules (src/core/answers/spelling.ts) apply them to every set.
  const answers = unique([name, ...(ALIASES[code] ?? []), ...sharedWith])

  const item = { id: code, answers, prompt: { type: 'image', src: `img/${file}` } }
  const notesFor = []
  if (sharedWith.length) notesFor.push(`Also the flag of ${joinNames(sharedWith)}.`)
  if (explainByCode[code]) notesFor.push(explainByCode[code])
  if (notesFor.length) item.explain = notesFor.join(' ')
  item.group = TERRITORIES.has(code) ? 2 : 1
  return item
})

// Countries first, then territories, and each from the best known to the least.
const place = new Map(FAMILIAR_FIRST.map((code, index) => [code, index]))
if (place.size !== FAMILIAR_FIRST.length) throw new Error('a flag is listed twice in FAMILIAR_FIRST')
for (const item of items) {
  if (!place.has(item.id)) throw new Error(`"${item.id}" has no place in FAMILIAR_FIRST`)
}
items.sort((a, b) => a.group - b.group || place.get(a.id) - place.get(b.id))

const codes = new Set(items.map((item) => item.id))
for (const code of [...TERRITORIES, ...FAMILIAR_FIRST, ...Object.keys(ALIASES), ...Object.keys(explainByCode)]) {
  if (!codes.has(code)) throw new Error(`"${code}" is in this script's tables but not in the Anki deck`)
}

const deck = {
  id: 'flags',
  name: 'Flags of the world',
  description: `${items.filter((item) => item.group === 1).length} countries, the best known first, then ${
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
