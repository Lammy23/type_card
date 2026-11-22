import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseDeck } from './core/sets/deck.ts'
import { svgSizeProblem } from './core/sets/svg.ts'

/**
 * Checks the example sets as they are on disk, pictures included. These are
 * the files copied into every new vault, so a broken one reaches every user.
 */
const decksDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'decks')
const folders = readdirSync(decksDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))

describe.each(folders)('example set "%s"', (folder) => {
  const dir = join(decksDir, folder)
  const itemsFile = join(dir, 'items.json')
  const deck = parseDeck(readJson(join(dir, 'deck.json')), existsSync(itemsFile) ? readJson(itemsFile) : undefined, {
    asset: (relative) => join(dir, relative),
  })
  const images = deck.items.flatMap((item) => (item.prompt.type === 'image' ? [{ id: item.id, prompt: item.prompt }] : []))

  it('loads', () => {
    expect(deck.items.length).toBeGreaterThan(0)
  })

  it('has a file for every picture', () => {
    const missing = images.filter(({ prompt }) => !existsSync(prompt.url ?? '')).map(({ prompt }) => prompt.src)
    expect(missing).toEqual([])
  })

  // An SVG with a viewBox but no width and height has proportions and no
  // size. Uruguay, Norway, Bangladesh, Christmas Island, Kiribati and Denmark
  // were drawn 0 by 0 for that reason.
  it('has a width, height and viewBox on every SVG picture', () => {
    const problems = images
      .filter(({ prompt }) => prompt.src.toLowerCase().endsWith('.svg') && existsSync(prompt.url ?? ''))
      .map(({ prompt }) => ({ file: prompt.src, problem: svgSizeProblem(readFileSync(prompt.url ?? '', 'utf8')) }))
      .filter(({ problem }) => problem !== null)
    expect(problems).toEqual([])
  })

  it('has every part its 3D prompts point at in its scene', () => {
    const models = deck.items.flatMap((item) => (item.prompt.type === 'model3d' ? [{ id: item.id, prompt: item.prompt }] : []))
    if (models.length === 0) return
    const file = deck.scene?.url ?? ''
    expect(existsSync(file), `scene file ${deck.scene?.src}`).toBe(true)

    // A GLB is a 12-byte header, then a JSON chunk that names every node.
    const glb = readFileSync(file)
    expect(glb.toString('latin1', 0, 4)).toBe('glTF')
    const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12))) as { nodes: { name?: string; mesh?: number }[] }
    const meshes = new Set(json.nodes.filter((node) => node.mesh !== undefined).map((node) => node.name))
    const absent = models.flatMap(({ id, prompt }) => prompt.targets.filter((name) => !meshes.has(name)).map((name) => `${id}: ${name}`))
    expect(absent).toEqual([])
  })
})
