// Builds decks/skull from the Z-Anatomy atlas.
//
//   node tools/build-skull-deck.mjs [path/to/Startup.blend]
//
// The atlas is Z-Anatomy.zip from github.com/Z-Anatomy/Models-of-human-anatomy.
// Unzip Startup.blend from it into model_sources/z-anatomy/ (kept out of git).
// Blender does the export: set BLENDER to blender.exe if it is not found.
//
// The atlas gives the meshes. This script adds what a typed answer needs: the
// names to accept, a clue, a line of explanation, and which meshes go together.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(process.argv[2] ?? join(root, 'model_sources', 'z-anatomy', 'Startup.blend'))
const out = join(root, 'decks', 'skull')

// ---- what the atlas does not say ------------------------------------------

/**
 * The 22 bones under their 14 names. The first eight can be felt through the
 * skin and make the first lesson; the other six are inside.
 * `targets` are mesh names in the GLB, set in tools/models/export-skull.py.
 */
const BONES = [
  {
    id: 'frontal',
    answers: ['frontal', 'frontal bone'],
    targets: ['frontal'],
    clue: 'the forehead',
    explain: 'The frontal bone is the forehead and the roof of the eye sockets.',
  },
  {
    id: 'parietal',
    answers: ['parietal', 'parietal bone'],
    targets: ['parietal-l', 'parietal-r'],
    clue: 'the roof and upper sides of the head, a pair',
    explain: 'The two parietal bones form the roof and upper sides of the braincase.',
  },
  {
    id: 'temporal',
    answers: ['temporal', 'temporal bone'],
    targets: ['temporal-l', 'temporal-r'],
    clue: 'the temple, around the ear, a pair',
    explain: 'The temporal bones sit at the temples and house the ears.',
  },
  {
    id: 'occipital',
    answers: ['occipital', 'occipital bone'],
    targets: ['occipital'],
    clue: 'the back and base of the head',
    explain: 'The occipital bone is the back and base of the braincase. The spinal cord passes through it.',
  },
  {
    id: 'nasal',
    answers: ['nasal', 'nasal bone'],
    targets: ['nasal-l', 'nasal-r'],
    clue: 'the bridge of the nose, a pair',
    explain: 'The two small nasal bones form the bridge of the nose.',
  },
  {
    id: 'zygomatic',
    answers: ['zygomatic', 'zygomatic bone', 'zygoma'],
    targets: ['zygomatic-l', 'zygomatic-r'],
    clue: 'the cheekbone, a pair',
    explain: 'The zygomatic bones are the cheekbones, below and outside each eye.',
  },
  {
    id: 'maxilla',
    answers: ['maxilla', 'maxillary bone'],
    targets: ['maxilla-l', 'maxilla-r'],
    clue: 'the upper jaw, a pair',
    explain: 'The two maxillae form the upper jaw and hold the upper teeth.',
  },
  {
    id: 'mandible',
    answers: ['mandible'],
    targets: ['mandible'],
    clue: 'the lower jaw',
    explain: 'The mandible is the lower jaw, the only bone of the skull that moves.',
  },
  {
    id: 'sphenoid',
    answers: ['sphenoid', 'sphenoid bone'],
    targets: ['sphenoid'],
    clue: 'butterfly-shaped, behind the eye sockets',
    explain: 'The sphenoid spans the skull behind the eyes and touches every other bone of the braincase.',
  },
  {
    id: 'ethmoid',
    answers: ['ethmoid', 'ethmoid bone'],
    targets: ['ethmoid'],
    clue: 'between the eye sockets, at the roof of the nose',
    explain: 'The ethmoid is a light, spongy bone between the eye sockets.',
  },
  {
    id: 'lacrimal',
    answers: ['lacrimal', 'lacrimal bone'],
    targets: ['lacrimal-l', 'lacrimal-r'],
    clue: 'the inner wall of the eye socket, a pair',
    explain: 'The lacrimal bones are the smallest bones of the face, beside the tear ducts.',
  },
  {
    id: 'palatine',
    answers: ['palatine', 'palatine bone'],
    targets: ['palatine-l', 'palatine-r'],
    clue: 'the back of the roof of the mouth, a pair',
    explain: 'The palatine bones form the back of the hard palate.',
  },
  {
    id: 'inferior-nasal-concha',
    answers: ['inferior nasal concha', 'inferior concha', 'inferior turbinate'],
    targets: ['concha-l', 'concha-r'],
    clue: 'a scroll of bone on the side wall of the nose, a pair',
    explain: 'The inferior nasal conchae are thin scrolls on the side walls of the nose.',
  },
  {
    id: 'vomer',
    answers: ['vomer'],
    targets: ['vomer'],
    clue: 'the lower back part of the wall between the nostrils',
    explain: 'The vomer is the thin blade at the back of the nasal septum.',
  },
]

const deck = {
  id: 'skull',
  name: 'Bones of the skull',
  description: '22 bones under 14 names: the eight you can feel, then the six inside.',
  scene: 'scene.glb',
  lessonSize: 8,
  source:
    'Models: "Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0", derived from ' +
    '"BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan". ' +
    'Exported by tools/build-skull-deck.mjs. This set is shared under CC BY-SA 4.0.',
}

// ---- running Blender ------------------------------------------------------

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER
  const home = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Blender Foundation')
  if (existsSync(home)) {
    const versions = readdirSync(home).sort().reverse()
    for (const version of versions) {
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

if (!existsSync(source)) {
  throw new Error(`${source} is not there. See the top of this file for where to get the atlas.`)
}

const work = mkdtempSync(join(tmpdir(), 'typecard-skull-'))
try {
  const raw = join(work, 'scene.glb')
  // --disable-autoexec: the atlas carries scripts of its own, and none of them should run.
  const run = spawnSync(
    findBlender(),
    ['-b', '--factory-startup', '--disable-autoexec', source, '--python', join(root, 'tools', 'models', 'export-skull.py'), '--', raw],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  const report = `${run.stdout ?? ''}${run.stderr ?? ''}`.split(/\r?\n/).filter((line) => line.includes('TYPECARD'))
  if (run.error) throw new Error(`could not run Blender: ${run.error.message}`)
  if (!existsSync(raw) || !report.some((line) => line.includes('TYPECARD OK'))) {
    throw new Error(`the export failed:\n${report.join('\n') || `${run.stdout}\n${run.stderr}`.slice(-2000)}`)
  }

  // Everything is checked before the old set is removed.
  const glb = readFileSync(raw)
  const names = meshNames(glb)
  for (const bone of BONES) {
    for (const target of bone.targets) {
      if (!names.has(target)) throw new Error(`"${bone.id}" points at "${target}", which is not a mesh in the export`)
    }
  }

  const items = BONES.map(({ id, answers, targets, clue, explain }) => ({
    id,
    answers,
    prompt: { type: 'model3d', targets },
    clue,
    explain,
  }))

  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'deck.json'), `${JSON.stringify(deck, null, 2)}\n`)
  writeFileSync(join(out, 'items.json'), `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`)
  writeFileSync(join(out, 'scene.glb'), glb)

  console.log(report.join('\n').replace(/TYPECARD OK: /, ''))
  console.log(`Wrote ${items.length} names over ${names.size} meshes (${(glb.length / 1e6).toFixed(1)} MB) to ${out}`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
