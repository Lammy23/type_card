import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Ajv } from 'ajv'
import { describe, expect, it } from 'vitest'
import { folderFiles, setFolders } from '../cli/files.ts'
import { checkSet, checkVault, type CheckCode } from './core/sets/check.ts'
import { deckSchema, itemsSchema } from './core/format/format.ts'
import { generatedFiles } from './core/format/generated.ts'

/**
 * The checker against real folders: the example sets, which must be clean,
 * and tests/broken-sets, where each folder has one thing wrong with it that
 * the checker has to name.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const decksDir = join(root, 'decks')
const brokenDir = join(root, 'tests', 'broken-sets')

/** What each broken set must be told: the check that fires, and words its message has to hold. */
const BROKEN: Record<string, [CheckCode, ...string[]][]> = {
  'bad-json': [['json', 'deck.json is not valid JSON']],
  'missing-name': [['load', '"name" must be text']],
  'bad-option': [['load', '"mixups" must be "instant" or "enter"']],
  'empty-items': [['load', 'the set has no items']],
  'several-faults': [
    ['load', 'item 2 ("Ne")', '"answers" must list at least one answer'],
    ['load', 'item 3 ("Ar")', 'unknown prompt type "picture"'],
    ['load', 'item 4', '"id" must be text'],
  ],
  'duplicate-id': [['load', 'two items share the id "He"']],
  'blank-answer': [['load', 'item "Ne" has an answer with nothing to type in it']],
  'path-outside': [['load', '"../flags/img/jp.svg" must be a path inside the set\'s folder']],
  'lookalike-unknown': [['load', '"lookalikes" names "Xe", which is not an item']],
  'no-scene-field': [['load', 'item "cube" is a 3D prompt, so deck.json needs "scene"']],
  'missing-picture': [['picture-missing', 'item "fr"', 'img/fr.svg']],
  'picture-wrong-case': [['picture-missing', 'img/JP.svg', 'capitals included']],
  'svg-no-size': [['picture-size', 'img/jp.svg', 'width, height']],
  'scene-missing': [['scene-missing', 'scene.glb']],
  'scene-not-glb': [['scene-unreadable', 'not a GLB file']],
  'part-not-in-scene': [
    ['scene-part', 'item "sphere"', '"sphere-r"', 'Did you mean "sphere-l"?'],
    ['scene-part', 'item "cone"', '"cones"', 'Did you mean "cone"?'],
    ['scene-part', '"scene.frame" names "floor"'],
  ],
  'misspelt-field': [
    ['unknown-field', 'deck.json', '"lesonSize"', 'Did you mean "lessonSize"?'],
    ['unknown-field', 'item "He"', '"explanation"', 'Did you mean "explain"?'],
    ['unknown-field', 'item "Ne", "prompt"', '"size"'],
  ],
  'items-twice': [['items-ignored', 'the "items" in deck.json are not read']],
  'no-source': [['no-source', 'there is no "source"']],
  'same-prompt': [['same-prompt', 'items "He" and "He-2" show the same prompt']],
  'answer-twice': [
    ['answer-twice', 'item "lc"', '"St Lucia"'],
    ['answer-twice', 'item "ci"', '"cote divoire"'],
  ],
  'answer-spacing': [['answer-spacing', 'item "He"', '"helium "']],
  'latex-braces': [['latex-braces', 'item "half"', 'never closed']],
  'picture-kind': [['picture-kind', 'img/jp.tiff']],
  'card-field-unknown': [['load', 'card "abbr": "type" names "abbrev", which is not in "fields" (name, capital, abbr)']],
  'cards-alike': [['same-prompt', 'cards "capital" and "abbr" show the same field', 'Give each a different "ask"']],
  'record-misspelt': [
    ['unknown-field', 'deck.json, card "capital"', '"prompt"', 'Did you mean "show"?'],
    ['unknown-field', 'record "qc"', '"captial"', 'Did you mean "capital"?'],
  ],
  'record-no-card': [
    ['card-unused', 'no card uses the field "abbr"'],
    ['card-unused', '1 record makes no card', '"nu"'],
  ],
}

describe('the example sets', () => {
  const reports = checkVault(setFolders(decksDir).map((folder) => ({ folder, files: folderFiles(join(decksDir, folder)) })))

  it.each(reports)('$folder has no errors and no warnings', (report) => {
    expect(report.findings.filter((finding) => finding.level !== 'note')).toEqual([])
    expect(report.items).toBeGreaterThan(0)
  })

  const ajv = new Ajv()
  const deck = ajv.compile(deckSchema())
  const items = ajv.compile(itemsSchema())
  const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))

  it.each(setFolders(decksDir))('%s fits the schemas', (folder) => {
    deck(readJson(join(decksDir, folder, 'deck.json')))
    expect(deck.errors ?? []).toEqual([])
    const itemsFile = join(decksDir, folder, 'items.json')
    if (!existsSync(itemsFile)) return
    items(readJson(itemsFile))
    expect(items.errors ?? []).toEqual([])
  })
})

describe('the broken sets', () => {
  it('are all expected', () => {
    expect(readdirSync(brokenDir).sort()).toEqual(Object.keys(BROKEN).sort())
  })

  describe.each(Object.entries(BROKEN))('%s', (folder, expected) => {
    const report = checkSet(folder, folderFiles(join(brokenDir, folder)))

    it.each(expected)('is told: %s %s', (code, ...words) => {
      const named = report.findings.some((finding) => finding.code === code && words.every((word) => finding.message.includes(word)))
      expect(named, report.findings.map((finding) => `${finding.code}: ${finding.message}`).join('\n')).toBe(true)
    })

    it('is told nothing else', () => {
      const others = report.findings.filter((finding) => finding.level !== 'note' && !expected.some(([code]) => code === finding.code))
      expect(others).toEqual([])
      expect(report.findings.filter((finding) => finding.level !== 'note')).toHaveLength(expected.length)
    })
  })
})

describe('a vault', () => {
  const vault = join(root, 'tests', 'broken-vault')

  it('is refused two sets with one id, and the second is the one told', () => {
    const reports = checkVault(setFolders(vault).map((folder) => ({ folder, files: folderFiles(join(vault, folder)) })))
    expect(reports.map((report) => report.folder)).toEqual(['gases', 'gases-copy'])
    expect(reports[0].findings).toEqual([])
    expect(reports[1].findings.map((finding) => finding.code)).toEqual(['same-id'])
    expect(reports[1].findings[0].message).toContain('also the id of the set in gases')
  })
})

describe('the command', () => {
  const run = (...args: string[]) => {
    const done = spawnSync(process.execPath, [join(root, 'cli', 'typecard.ts'), ...args], { encoding: 'utf8', cwd: root })
    return { code: done.status, out: done.stdout, err: done.stderr }
  }

  it('passes the example sets', () => {
    const done = run('check', 'decks')
    expect(done.out).toContain('canada: Provinces and territories of Canada, 78 items from 13 records')
    expect(done.out).toContain('8 sets checked')
    expect(done.code).toBe(0)
  })

  it('fails a set with an error, and says which', () => {
    const done = run('check', 'tests/broken-sets/missing-picture')
    expect(done.out).toContain('error    item "fr": there is no file img/fr.svg')
    expect(done.code).toBe(1)
  })

  it('passes a set with only warnings, unless told to be strict', () => {
    expect(run('check', 'tests/broken-sets/no-source').code).toBe(0)
    expect(run('check', 'tests/broken-sets/no-source', '--strict').code).toBe(1)
  })

  it('prints JSON an agent can read', () => {
    const done = run('check', 'tests/broken-sets/svg-no-size', '--json')
    const report = JSON.parse(done.out) as { ok: boolean; errors: number; sets: { folder: string; findings: { code: string; item?: string }[] }[] }
    expect(report.ok).toBe(false)
    expect(report.errors).toBe(1)
    expect(report.sets[0].folder).toBe('svg-no-size')
    expect(report.sets[0].findings[0]).toMatchObject({ level: 'error', code: 'picture-size', item: 'jp' })
  })

  it('says so when there is nothing to check', () => {
    expect(run('check', 'src').code).toBe(2)
    expect(run('check', 'no-such-folder').err).toContain('is not a folder')
    expect(run('chekc').code).toBe(2)
  })

  it('prints the format and the schemas', () => {
    expect(run('format').out).toContain('# The Type Card set format')
    expect(JSON.parse(run('schema', 'items').out)).toEqual(itemsSchema())
  })
})

describe('the files written from the format', () => {
  // Line endings are set aside: Git may check a file out with either kind.
  const tidy = (text: string) => text.replace(/\r\n/g, '\n')

  it.each(Object.entries(generatedFiles()))('%s is up to date. If not, run: npm run format-docs', (path, content) => {
    expect(tidy(readFileSync(join(root, path), 'utf8'))).toBe(content)
  })
})
