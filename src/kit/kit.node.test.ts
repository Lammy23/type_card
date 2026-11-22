// From the Lammy 10K kit, app/kit.node.test.ts. Change it there and run npm run kit, never here.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The files this program has from the Lammy 10K kit are copies. They are
 * changed in the kit and copied again with `npm run kit`, never changed here,
 * so a fix made once reaches every program. This fails when a copy has been
 * changed here, and, when the kit is beside the program, when the kit has
 * moved on and the program has not taken it.
 */

interface Entry {
  path: string
  from: string
  kitSha: string
  sha: string
}
interface Manifest {
  kit: string
  places: { from: string; to: string }[]
  files: Entry[]
}

const root = resolve(import.meta.dirname, '../..')
const manifest = JSON.parse(readFileSync(join(import.meta.dirname, 'kit.json'), 'utf8')) as Manifest
const kit = resolve(root, manifest.kit)
const read = (path: string) => readFileSync(path, 'utf8')
const sha = (text: string) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex')

describe('the copies from the Lammy 10K kit', () => {
  it('are as the kit made them', () => {
    const changed = manifest.files.filter((entry) => !existsSync(join(root, entry.path)) || sha(read(join(root, entry.path))) !== entry.sha).map((entry) => entry.path)
    expect(changed, 'Changed in this program. Make the change in the kit, then run npm run kit').toEqual([])
  })

  it.skipIf(!existsSync(kit))('are up to date with the kit', () => {
    const behind = manifest.files.filter((entry) => !existsSync(join(kit, entry.from)) || sha(read(join(kit, entry.from))) !== entry.kitSha).map((entry) => entry.from)
    const known = new Set(manifest.files.map((entry) => entry.from))
    for (const place of manifest.places) {
      const full = join(kit, place.from)
      const all = statSync(full).isDirectory()
        ? readdirSync(full, { recursive: true }).map((name) => relative(kit, join(full, String(name))).split(sep).join('/')).filter((path) => statSync(join(kit, path)).isFile())
        : [place.from]
      for (const path of all) if (!known.has(path)) behind.push(path)
    }
    expect(behind, 'The kit has moved on. Run npm run kit').toEqual([])
  })
})
