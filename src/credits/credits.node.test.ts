import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
// @ts-expect-error: a build script, in plain JavaScript
import { hashOf, licencesPage } from '../../tools/pictures.mjs'
import { creditsOf, licences, sources } from './credits.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (...path: string[]) => readFileSync(join(root, ...path), 'utf8').replace(/\r\n/g, '\n')

/** A public repository may only hold pictures that may be shared, so each needs a source and a licence. */
describe.each(['flags', 'canada'])('the pictures of the %s set', (set) => {
  const listed = sources.filter((source) => source.set === set)

  it('each have a source, and are the picture that source was checked for', () => {
    const files = Object.assign({}, ...listed.map((source) => source.files)) as Record<string, string>
    const have = Object.fromEntries(readdirSync(join(root, 'decks', set, 'img')).map((name) => [name, hashOf(read('decks', set, 'img', name))]))
    expect(have).toEqual(files)
    expect(listed.flatMap((source) => Object.keys(source.files))).toHaveLength(Object.keys(files).length)
  })

  it('each have a licence, the page that states it, and a maker', () => {
    for (const source of listed) {
      expect(Object.keys(licences), source.title).toContain(source.licence)
      expect(source.page, source.title).toMatch(/^https:\/\//)
      expect(source.by, source.title).not.toBe('')
    }
  })

  it('are credited in the set itself, so the credit goes where the set goes', () => {
    const { source } = JSON.parse(read('decks', set, 'deck.json')) as { source: string }
    expect(source).toContain(creditsOf(set))
    for (const entry of listed.filter((each) => each.licence.startsWith('CC BY'))) {
      expect(source).toContain(entry.by)
      expect(source).toContain(licences[entry.licence])
    }
  })
})

it('docs/picture-licences.md is up to date (node tools/pictures.mjs writes it)', () => {
  expect(read('docs', 'picture-licences.md')).toBe(licencesPage())
})
