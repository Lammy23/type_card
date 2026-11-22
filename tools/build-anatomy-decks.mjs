// Builds the anatomy sets from the Z-Anatomy atlas: decks/skull, decks/hand
// and decks/skeleton.
//
//   node tools/build-anatomy-decks.mjs [set ...]      (no names: all of them)
//
// The atlas is Z-Anatomy.zip from github.com/Z-Anatomy/Models-of-human-anatomy.
// Unzip Startup.blend from it into model_sources/z-anatomy/ (kept out of git).
// Blender does the export: set BLENDER to blender.exe if it is not found.
//
// Each set is described in tools/anatomy/<set>.mjs: which meshes of the atlas
// it takes, and what a typed answer needs on top of them: the names to
// accept, a clue, a line of explanation, and which meshes go together.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(process.env.ATLAS ?? join(root, 'model_sources', 'z-anatomy', 'Startup.blend'))
const SETS = ['skull', 'hand', 'skeleton']

const SOURCE =
  'Models: "Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0", derived from ' +
  '"BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan". ' +
  'Exported by tools/build-anatomy-decks.mjs. This set is shared under CC BY-SA 4.0.'

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER
  const home = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Blender Foundation')
  if (existsSync(home)) {
    for (const version of readdirSync(home).sort().reverse()) {
      const exe = join(home, version, 'blender.exe')
      if (existsSync(exe)) return exe
    }
  }
  return 'blender'
}

/** The names of the meshes in a GLB, read from its JSON chunk. */
function meshNames(glb) {
  if (glb.toString('latin1', 0, 4) !== 'glTF') throw new Error('Blender did not write a GLB')
  const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
  return new Set(json.nodes.filter((node) => node.mesh !== undefined).map((node) => node.name))
}

async function build(name, work) {
  const set = (await import(pathToFileURL(join(root, 'tools', 'anatomy', `${name}.mjs`)).href)).default
  const out = join(root, 'decks', set.deck.id)
  const specFile = join(work, `${name}.json`)
  const raw = join(work, `${name}.glb`)
  writeFileSync(specFile, JSON.stringify(set.spec))

  // --disable-autoexec: the atlas carries scripts of its own, and none of them should run.
  const run = spawnSync(
    findBlender(),
    ['-b', '--factory-startup', '--disable-autoexec', source, '--python', join(root, 'tools', 'models', 'export-parts.py'), '--', specFile, raw],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  const report = `${run.stdout ?? ''}${run.stderr ?? ''}`.split(/\r?\n/).filter((line) => line.includes('TYPECARD'))
  if (run.error) throw new Error(`could not run Blender: ${run.error.message}`)
  if (!existsSync(raw) || !report.some((line) => line.includes('TYPECARD OK'))) {
    throw new Error(`${name}: the export failed:\n${report.join('\n') || `${run.stdout}\n${run.stderr}`.slice(-2000)}`)
  }

  // Everything is checked before the old set is removed.
  const glb = readFileSync(raw)
  const names = meshNames(glb)
  for (const item of set.items) {
    for (const target of item.targets) {
      if (!names.has(target)) throw new Error(`${name}: "${item.id}" points at "${target}", which is not a mesh in the export`)
    }
  }

  const items = set.items.map(({ id, answers, targets, views, clue, explain }) => ({
    id,
    answers,
    prompt: views ? { type: 'model3d', targets, views } : { type: 'model3d', targets },
    clue,
    explain,
  }))
  // A set may say how near the view comes to a small part. See `closest` in src/core/sets/types.ts.
  const deck = { ...set.deck, scene: set.closest ? { src: 'scene.glb', closest: set.closest } : 'scene.glb', source: SOURCE }

  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'deck.json'), `${JSON.stringify(deck, null, 2)}\n`)
  writeFileSync(join(out, 'items.json'), `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`)
  writeFileSync(join(out, 'scene.glb'), glb)
  console.log(
    `${set.deck.id}: ${items.length} names over ${names.size} meshes, ${(glb.length / 1e6).toFixed(1)} MB. ` +
      report.join(' ').replace(/TYPECARD OK: /, ''),
  )
}

const wanted = process.argv.slice(2)
for (const name of wanted) if (!SETS.includes(name)) throw new Error(`no such set "${name}". Sets: ${SETS.join(', ')}`)
if (!existsSync(source)) throw new Error(`${source} is not there. See the top of this file for where to get the atlas.`)

const work = mkdtempSync(join(tmpdir(), 'typecard-anatomy-'))
try {
  for (const name of wanted.length ? wanted : SETS) await build(name, work)
} finally {
  rmSync(work, { recursive: true, force: true })
}
