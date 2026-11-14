import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SKILL_FOLDER, kitFiles } from './kit-files.ts'

/**
 * The agent kit as a vault gets it. The files are written into a folder the
 * way the app writes them, and the checker that came with them is then run
 * with plain Node, as an agent opened in that folder would run it.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const kit = kitFiles()
let vault = ''

beforeAll(() => {
  vault = mkdtempSync(join(tmpdir(), 'typecard-kit-'))
  for (const [path, text] of Object.entries(kit)) {
    mkdirSync(dirname(join(vault, path)), { recursive: true })
    writeFileSync(join(vault, path), text)
  }
  cpSync(join(root, 'decks', 'elements'), join(vault, 'elements'), { recursive: true })
  cpSync(join(root, 'tests', 'broken-sets', 'svg-no-size'), join(vault, 'svg-no-size'), { recursive: true })
})
afterAll(() => rmSync(vault, { recursive: true, force: true }))

const check = (...args: string[]) => {
  const done = spawnSync(process.execPath, ['.typecard/typecard.mjs', 'check', ...args], { cwd: vault, encoding: 'utf8' })
  return { code: done.status, out: done.stdout + done.stderr }
}

describe('the files a vault is given', () => {
  it('are the instructions, the skill, the checker and the schemas', () => {
    expect(Object.keys(kit)).toEqual(
      expect.arrayContaining([
        'AGENTS.md',
        `${SKILL_FOLDER}/SKILL.md`,
        `${SKILL_FOLDER}/format.md`,
        `${SKILL_FOLDER}/examples/greek-letters/deck.json`,
        `${SKILL_FOLDER}/examples/greek-letters/items.json`,
        `${SKILL_FOLDER}/examples/polygons/deck.json`,
        `${SKILL_FOLDER}/examples/polygons/items.json`,
        `${SKILL_FOLDER}/examples/polygons/img/7.svg`,
        '.typecard/typecard.mjs',
        '.typecard/schema/deck.schema.json',
        '.typecard/schema/items.schema.json',
      ]),
    )
  })

  it('have one kind of line ending, whatever Git checked out', () => {
    expect(Object.entries(kit).filter(([, text]) => text.includes('\r')).map(([path]) => path)).toEqual([])
  })

  it('name the example sets in AGENTS.md, with nothing left to fill in', () => {
    expect(kit['AGENTS.md']).toContain('`elements`, `flags`')
    expect(kit['AGENTS.md']).not.toContain('{{')
  })

  it('give the skill a name and a description for Claude Code to find it by', () => {
    const skill = kit[`${SKILL_FOLDER}/SKILL.md`]
    expect(skill.startsWith('---\nname: typecard-set\ndescription: ')).toBe(true)
    const description = /^description: (.*)$/m.exec(skill)?.[1] ?? ''
    expect(description.length).toBeGreaterThan(80)
    expect(description.length).toBeLessThan(1024)
  })

  it('point only at files that are there', () => {
    const skill = kit[`${SKILL_FOLDER}/SKILL.md`]
    const links = [...skill.matchAll(/\]\(([^)#]+)\)/g)].map((match) => match[1])
    expect(links.length).toBeGreaterThan(2)
    for (const link of links) {
      const target = `${SKILL_FOLDER}/${link}`
      const there = Object.keys(kit).some((path) => path === target || path.startsWith(`${target}/`))
      expect(there, `SKILL.md links to ${link}`).toBe(true)
    }
    for (const path of ['.typecard/typecard.mjs', `${SKILL_FOLDER}/SKILL.md`]) expect(kit['AGENTS.md']).toContain(path)
  })
})

describe('the checker a vault is given', () => {
  it('runs with Node alone and passes a good set', () => {
    const done = check('elements')
    expect(done.out).toContain('elements: Element symbols, 8 items')
    expect(done.code).toBe(0)
  })

  it('fails a broken one and says why', () => {
    const done = check('svg-no-size')
    expect(done.out).toContain('img/jp.svg cannot be sized')
    expect(done.code).toBe(1)
  })

  it('checks the whole vault when given no folder, and leaves the app\'s own folders out', () => {
    const done = check()
    expect(done.out).toContain('2 sets checked')
    expect(done.out).not.toContain('greek-letters')
  })

  it('finds nothing to say about the two worked examples', () => {
    const done = check(`${SKILL_FOLDER}/examples`, '--strict')
    expect(done.out).toContain('greek-letters: Greek letters, 24 items\n  ok')
    expect(done.out).toContain('polygons: Regular polygons, 10 items\n  ok')
    expect(done.code).toBe(0)
  })
})
