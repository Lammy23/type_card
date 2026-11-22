// Builds decks/solids: twelve solid shapes, made here from nothing.
//
//   node tools/build-solids-deck.mjs
//
// This is the example of a 3D set with no model file behind it. The shapes
// come from three.js's own geometry classes and are written straight into a
// GLB, so there is nothing to download and nothing to license.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  SphereGeometry,
  TetrahedronGeometry,
  TorusGeometry,
} from 'three'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'decks', 'solids')

/**
 * Each solid, about 1.6 units across. `flat` gives it faces that meet at
 * edges, which is what makes a polyhedron look like one; round solids keep
 * their smooth shading.
 */
const SOLIDS = [
  {
    id: 'tetrahedron',
    answers: ['tetrahedron', 'triangular pyramid'],
    shape: () => new TetrahedronGeometry(1),
    flat: true,
    clue: 'four faces, all triangles',
    explain: 'A tetrahedron has 4 triangular faces, 4 corners and 6 edges. It is the simplest solid there is.',
  },
  {
    id: 'cube',
    answers: ['cube', 'hexahedron'],
    shape: () => new BoxGeometry(1.25, 1.25, 1.25),
    flat: true,
    clue: 'six faces, all squares',
    explain: 'A cube has 6 square faces, 8 corners and 12 edges.',
  },
  {
    id: 'octahedron',
    answers: ['octahedron'],
    shape: () => new OctahedronGeometry(0.95),
    flat: true,
    clue: 'eight faces, all triangles; two pyramids base to base',
    explain: 'An octahedron has 8 triangular faces, 6 corners and 12 edges.',
  },
  {
    id: 'dodecahedron',
    answers: ['dodecahedron'],
    shape: () => new DodecahedronGeometry(0.9),
    flat: true,
    clue: 'twelve faces, all pentagons',
    explain: 'A dodecahedron has 12 pentagonal faces, 20 corners and 30 edges.',
  },
  {
    id: 'icosahedron',
    answers: ['icosahedron'],
    shape: () => new IcosahedronGeometry(0.9),
    flat: true,
    clue: 'twenty faces, all triangles',
    explain: 'An icosahedron has 20 triangular faces, 12 corners and 30 edges.',
  },
  {
    id: 'sphere',
    answers: ['sphere', 'ball'],
    shape: () => new SphereGeometry(0.82, 40, 28),
    flat: false,
    clue: 'every point of its surface is the same distance from the centre',
    explain: 'A sphere is the set of points at one distance from a centre. It has no faces, edges or corners.',
  },
  {
    id: 'cylinder',
    answers: ['cylinder'],
    shape: () => new CylinderGeometry(0.62, 0.62, 1.5, 48),
    flat: false,
    clue: 'two equal circles joined by a curved side',
    explain: 'A cylinder has two circular ends of the same size and one curved side between them.',
  },
  {
    id: 'cone',
    answers: ['cone'],
    shape: () => new ConeGeometry(0.72, 1.55, 48),
    flat: false,
    clue: 'a circle that rises to a point',
    explain: 'A cone has one circular base and a curved side that narrows to a point, the apex.',
  },
  {
    id: 'torus',
    answers: ['torus', 'ring torus'],
    shape: () => new TorusGeometry(0.6, 0.24, 24, 64),
    flat: false,
    clue: 'a ring, the shape of a doughnut',
    explain: 'A torus is the ring made by sweeping a circle around an axis that does not touch it.',
  },
  {
    id: 'square-pyramid',
    answers: ['square pyramid', 'pyramid'],
    shape: () => new ConeGeometry(0.95, 1.4, 4).rotateY(Math.PI / 4),
    flat: true,
    clue: 'a square base and four triangles that meet at a point',
    explain: 'A square pyramid has 5 faces: a square base and 4 triangles. It has 5 corners and 8 edges.',
  },
  {
    id: 'triangular-prism',
    answers: ['triangular prism'],
    shape: () => new CylinderGeometry(0.8, 0.8, 1.45, 3),
    flat: true,
    clue: 'two triangles joined by three rectangles',
    explain: 'A triangular prism has 5 faces: 2 triangles and 3 rectangles. It has 6 corners and 9 edges.',
  },
  {
    id: 'hexagonal-prism',
    answers: ['hexagonal prism'],
    shape: () => new CylinderGeometry(0.72, 0.72, 1.3, 6),
    flat: true,
    clue: 'two hexagons joined by six rectangles',
    explain: 'A hexagonal prism has 8 faces: 2 hexagons and 6 rectangles. It has 12 corners and 18 edges.',
  },
]

const COLUMNS = 4
const SPACING = 2.3

/** The shape, tilted so three of its sides show from the front, at its place in the grid. */
function placed(solid, index) {
  let geometry = solid.shape()
  if (solid.flat) {
    if (geometry.index) geometry = geometry.toNonIndexed()
    geometry.computeVertexNormals()
  }
  geometry.rotateY(0.5).rotateX(0.38)
  const rows = Math.ceil(SOLIDS.length / COLUMNS)
  const column = index % COLUMNS
  const row = Math.floor(index / COLUMNS)
  geometry.translate((column - (COLUMNS - 1) / 2) * SPACING, ((rows - 1) / 2 - row) * SPACING, 0)
  return geometry
}

/** A GLB holding one mesh for each named geometry: positions, normals and, where there are any, indices. */
function writeGlb(named) {
  const chunks = []
  let length = 0
  const push = (typed) => {
    const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength)
    const offset = length
    chunks.push(bytes)
    length += bytes.length
    const pad = (4 - (length % 4)) % 4
    if (pad) {
      chunks.push(Buffer.alloc(pad))
      length += pad
    }
    return { offset, size: bytes.length }
  }

  const json = { asset: { version: '2.0', generator: 'Type Card tools/build-solids-deck.mjs' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [] }
  const accessor = (typed, type, target, bounds) => {
    const view = push(typed)
    json.bufferViews.push({ buffer: 0, byteOffset: view.offset, byteLength: view.size, target })
    const perItem = type === 'VEC3' ? 3 : 1
    json.accessors.push({
      bufferView: json.bufferViews.length - 1,
      componentType: typed instanceof Float32Array ? 5126 : 5125,
      count: typed.length / perItem,
      type,
      ...bounds,
    })
    return json.accessors.length - 1
  }

  for (const [name, geometry] of named) {
    const positions = new Float32Array(geometry.getAttribute('position').array)
    const normals = new Float32Array(geometry.getAttribute('normal').array)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox
    const primitive = {
      attributes: {
        POSITION: accessor(positions, 'VEC3', 34962, { min: box.min.toArray(), max: box.max.toArray() }),
        NORMAL: accessor(normals, 'VEC3', 34962),
      },
    }
    if (geometry.index) primitive.indices = accessor(new Uint32Array(geometry.index.array), 'SCALAR', 34963)
    json.meshes.push({ name, primitives: [primitive] })
    json.nodes.push({ name, mesh: json.meshes.length - 1 })
    json.scenes[0].nodes.push(json.nodes.length - 1)
  }
  json.buffers.push({ byteLength: length })

  let text = Buffer.from(JSON.stringify(json), 'utf8')
  if (text.length % 4) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 0x20)])
  const binary = Buffer.concat(chunks)
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(12 + 8 + text.length + 8 + binary.length, 8)
  const chunkHead = (size, type) => {
    const head = Buffer.alloc(8)
    head.writeUInt32LE(size, 0)
    head.writeUInt32LE(type, 4)
    return head
  }
  return Buffer.concat([header, chunkHead(text.length, 0x4e4f534a), text, chunkHead(binary.length, 0x004e4942), binary])
}

const glb = writeGlb(SOLIDS.map((solid, index) => [solid.id, placed(solid, index)]))

const deck = {
  id: 'solids',
  name: 'Solid shapes',
  description: 'Twelve solids: the five Platonic solids, then round ones, a pyramid and two prisms.',
  // Each shape is shown by itself with its edges drawn: the others are not context.
  scene: { src: 'scene.glb', alone: true },
  lessonSize: 6,
  source: 'Shapes generated by tools/build-solids-deck.mjs with three.js. Nothing here is under anyone else\'s licence.',
}
// Every shape is looked at from the front. Recall turns it part of the way round.
const items = SOLIDS.map(({ id, answers, clue, explain }) => ({
  id,
  answers,
  prompt: { type: 'model3d', targets: [id], views: ['anterior'] },
  clue,
  explain,
}))

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'deck.json'), `${JSON.stringify(deck, null, 2)}\n`)
writeFileSync(join(out, 'items.json'), `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`)
writeFileSync(join(out, 'scene.glb'), glb)
console.log(`solids: ${items.length} shapes, ${(glb.length / 1e3).toFixed(0)} kB, written to ${out}`)
