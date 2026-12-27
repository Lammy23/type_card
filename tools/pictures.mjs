// The pictures of the flags and Canada sets: where each one comes from, and
// under what licence. Everything about that is written once, in
// src/credits/pictures.json. The build scripts take their pictures through
// here, and docs/picture-licences.md and the app's About panel are made from
// the same file.
//
//   node tools/pictures.mjs       writes docs/picture-licences.md again
//
// To change a picture, change its entry in pictures.json and run the set's
// build script. It stops and says the new hash, which goes in the entry once
// the new picture has been looked at.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withSvgSize } from '../src/core/sets/svg.ts'
import { licences, sources } from '../src/credits/credits.ts'

export { creditsOf } from '../src/credits/credits.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Git may have checked an SVG out with either kind of line ending. The hash is of the text with one kind. */
const plain = (text) => text.replace(/\r\n/g, '\n')
export const hashOf = (text) => createHash('sha256').update(plain(text)).digest('hex').slice(0, 16)

/** Where the publisher keeps a picture. */
const addressOf = (source, name) =>
  source.download
    ? source.download.replace('{name}', name)
    : `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(source.title)}`

/**
 * Every picture of a set, by file name, as `{ name: svg }`. A picture already
 * in the set is used when it is the one pictures.json names. Any other is
 * downloaded from the project that publishes it. Either way it has to match
 * its hash, so a set never gets a picture nobody has looked at.
 */
export async function picturesOf(set) {
  const pictures = new Map()
  for (const source of sources.filter((entry) => entry.set === set)) {
    for (const [name, hash] of Object.entries(source.files)) {
      if (pictures.has(name)) throw new Error(`${name} is listed twice in pictures.json`)
      const file = join(root, 'decks', set, 'img', name)
      const have = existsSync(file) ? plain(readFileSync(file, 'utf8')) : null
      pictures.set(name, have !== null && hashOf(have) === hash ? have : await download(source, name, hash))
    }
  }
  return pictures
}

async function download(source, name, hash) {
  const address = addressOf(source, name)
  const response = await fetch(address, { headers: { 'user-agent': 'type-card-build/1.0' }, signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`${name}: ${address} answered ${response.status}`)
  // Every picture leaves here with a width, height and viewBox. Some arrive
  // with only a viewBox, which has proportions and no size, and the app once
  // drew those 0 by 0.
  const svg = withSvgSize(plain(await response.text()))
  if (hashOf(svg) !== hash) {
    throw new Error(`${name}: ${address} is not the picture that was checked. Look at it, then put ${hashOf(svg)} in pictures.json.`)
  }
  return svg
}

/** The text of docs/picture-licences.md. */
export function licencesPage() {
  const count = sources.reduce((sum, source) => sum + Object.keys(source.files).length, 0)
  const licence = (name) => (licences[name] ? `[${name}](${licences[name]})` : name)
  const lines = [
    '# Where the pictures come from',
    '',
    `The source and licence of all ${count} pictures in the flags and Canada sets. Written by \`node tools/pictures.mjs\` from \`src/credits/pictures.json\`: change that file, not this one.`,
    '',
    'The link in the Source column is the page that states the licence. Pictures are as published, except that a missing width, height or viewBox was filled in.',
    '',
    'A licence covers the drawing. Many places also have rules about how their flag or arms may be used, such as not suggesting that a government backs you. Those are not copyright and apply whatever the licence.',
  ]
  for (const [set, title] of [['flags', 'Flags of the world'], ['canada', 'Provinces and territories of Canada']]) {
    lines.push('', `## ${title}`, '', '| Picture | Source | By | Licence |', '| --- | --- | --- | --- |')
    for (const source of sources.filter((entry) => entry.set === set)) {
      const names = Object.keys(source.files)
      const files = names.length > 3 ? `${names.length} flags: ${names.map((name) => name.replace('.svg', '')).join(', ')}` : names.map((name) => `\`${name}\``).join(', ')
      lines.push(`| ${files} | [${source.title}](${source.page}) | ${source.by} | ${licence(source.licence)} |`)
    }
    for (const source of sources.filter((entry) => entry.set === set && entry.note)) lines.push('', `**${source.title}:** ${source.note}`)
  }
  return `${lines.join('\n')}\n`
}

export function writeLicences() {
  writeFileSync(join(root, 'docs', 'picture-licences.md'), licencesPage())
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) writeLicences()
