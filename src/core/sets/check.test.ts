import { describe, expect, it } from 'vitest'
import { checkSet, contentFindings, describeReports, sceneMeshes, tally, type SetFiles } from './check.ts'
import { parseDeck } from './deck.ts'

/** A set's folder held in memory. */
function files(entries: Record<string, string | Uint8Array | object>): SetFiles {
  const read = (path: string) => entries[path]
  return {
    text(path) {
      const found = read(path)
      if (found === undefined || found instanceof Uint8Array) return null
      return typeof found === 'string' ? found : JSON.stringify(found)
    },
    bytes(path) {
      const found = read(path)
      if (found === undefined) return null
      return found instanceof Uint8Array ? found : new TextEncoder().encode(typeof found === 'string' ? found : JSON.stringify(found))
    },
  }
}

const text = (id: string, ...answers: string[]) => ({ id, answers, prompt: { type: 'text', src: id } })
const DECK = { id: 'gases', name: 'Gases', source: 'A table.' }

/** The bytes of a GLB that holds nothing but the names of its meshes. */
function glb(names: string[]): Uint8Array {
  let json = JSON.stringify({ nodes: [...names.map((name) => ({ name, mesh: 0 })), { name: 'a-camera' }] })
  json += ' '.repeat((4 - (json.length % 4)) % 4)
  const bytes = new Uint8Array(20 + json.length)
  const view = new DataView(bytes.buffer)
  bytes.set(new TextEncoder().encode('glTF'), 0)
  view.setUint32(4, 2, true)
  view.setUint32(8, bytes.length, true)
  view.setUint32(12, json.length, true)
  bytes.set(new TextEncoder().encode('JSON'), 16)
  bytes.set(new TextEncoder().encode(json), 20)
  return bytes
}

describe('checkSet', () => {
  it('says ok to a good set, and how many items it has', () => {
    const report = checkSet('gases', files({ 'deck.json': DECK, 'items.json': [text('He', 'helium'), text('Ne', 'neon')] }))
    expect(report).toEqual({ folder: 'gases', id: 'gases', name: 'Gases', items: 2, records: null, findings: [] })
  })

  it('reads items kept in deck.json', () => {
    const report = checkSet('gases', files({ 'deck.json': { ...DECK, items: [text('He', 'helium')] } }))
    expect(report.items).toBe(1)
    expect(report.findings).toEqual([])
  })

  it('names every faulty item in one pass, and stops before what depends on them', () => {
    const items = [text('He', 'helium'), { id: 'Ne', prompt: { type: 'text', src: 'Ne' } }, { ...text('Ar', 'argon'), prompt: {} }]
    const report = checkSet('gases', files({ 'deck.json': { ...DECK, lookalikes: [['He', 'Ne']] }, 'items.json': items }))
    expect(report.findings.map((finding) => finding.code)).toEqual(['load', 'load'])
    expect(report.findings[0].message).toContain('item 2 ("Ne")')
    expect(report.findings[1].message).toContain('item 3 ("Ar")')
    expect(report.items).toBeNull()
  })

  it('puts errors before warnings before notes', () => {
    const items = [text('Niger', 'Niger'), text('Nigeria', 'Nigeria'), { id: 'jp', answers: ['Japan'], prompt: { type: 'image', src: 'img/jp.svg' } }]
    const report = checkSet('mixed', files({ 'deck.json': { id: 'mixed', name: 'Mixed' }, 'items.json': items }))
    expect(report.findings.map((finding) => finding.level)).toEqual(['error', 'warning', 'note'])
    expect(tally([report])).toEqual({ error: 1, warning: 1, note: 1 })
  })

  it('finds the meshes of a scene, and misses the ones that are not there', () => {
    const scene = glb(['cube', 'cone'])
    expect([...sceneMeshes(scene)]).toEqual(['cube', 'cone'])
    const part = (id: string, ...targets: string[]) => ({ id, answers: [id], prompt: { type: 'model3d', targets } })
    const report = checkSet('solids', files({ 'deck.json': { ...DECK, scene: 'scene.glb' }, 'items.json': [part('cube', 'cube'), part('ball', 'sphere')], 'scene.glb': scene }))
    expect(report.findings.map((finding) => [finding.code, finding.item])).toEqual([['scene-part', 'ball']])
    // A node with no mesh, such as a camera, is not something a prompt can light up.
    expect(sceneMeshes(scene).has('a-camera')).toBe(false)
  })
})

describe('contentFindings', () => {
  const deck = (items: object[], extra: object = {}) => parseDeck({ ...DECK, ...extra, items })

  it('notes an answer that begins another, once for each', () => {
    const found = contentFindings(deck([text('ne', 'Niger'), text('ng', 'Nigeria'), text('do', 'Dominica'), text('dr', 'Dominican Republic')]))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ level: 'note', code: 'answer-begins' })
    expect(found[0].message).toContain('2 answers begin')
    expect(found[0].message).toContain('"niger" begins "nigeria"')
  })

  it('does not note an item whose own short answer begins its own long one', () => {
    expect(contentFindings(deck([text('ba', 'Bosnia and Herzegovina', 'Bosnia'), text('jp', 'Japan')]))).toEqual([])
  })

  it('notes an answer two items share', () => {
    const found = contentFindings(deck([text('ge', 'Georgia'), text('us-ga', 'Georgia'), text('jp', 'Japan')]))
    expect(found.map((finding) => finding.code)).toEqual(['shared-answer'])
    expect(found[0].message).toContain('"georgia" (ge, us-ga)')
  })

  it('sees through folding and short spellings when it looks for an answer given twice', () => {
    const found = contentFindings(deck([text('lc', 'Saint Lucia', 'St. Lucia', 'saint  lucia'), text('mm', 'Myanmar', 'Burma')]))
    expect(found.map((finding) => [finding.code, finding.item])).toEqual([
      ['answer-twice', 'lc'],
      ['answer-spacing', 'lc'],
      ['answer-twice', 'lc'],
    ])
  })

  it('takes capitals to matter in a set that says they do', () => {
    expect(contentFindings(deck([text('a', 'CO', 'Co')], { fold: false }))).toEqual([])
    expect(contentFindings(deck([text('a', 'CO', 'Co')])).map((finding) => finding.code)).toEqual(['answer-twice'])
  })

  it('asks nothing of a set built by a rule', () => {
    const tables = parseDeck({ id: 'tables', name: 'Tables', generate: { rule: 'times-tables', from: 2, to: 4 } })
    expect(contentFindings(tables, true).every((finding) => finding.level === 'note')).toBe(true)
  })
})

describe('describeReports', () => {
  it('writes a block for each set and a line of totals', () => {
    const good = checkSet('gases', files({ 'deck.json': DECK, 'items.json': [text('He', 'helium')] }))
    const bad = checkSet('empty', files({ 'deck.json': '{' }))
    const words = describeReports([good, bad])
    expect(words).toContain('gases: Gases, 1 item\n  ok')
    expect(words).toContain('empty\n  error    deck.json is not valid JSON')
    expect(words).toContain('2 sets checked: 1 error.')
  })
})
