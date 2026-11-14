import { describe, expect, it } from 'vitest'
import { KIT_RECORD, hasKit, syncKit, type KitIO } from './kit.ts'

/** A vault held in memory, with a count of the writes made to it. */
function memoryVault(start: Record<string, string> = {}) {
  const files = new Map(Object.entries(start))
  const writes: string[] = []
  const io: KitIO = {
    read: async (path) => files.get(path) ?? null,
    write: async (path, text) => {
      files.set(path, text)
      writes.push(path)
    },
  }
  return { files, writes, io }
}

const KIT = { 'AGENTS.md': '# A vault\n', '.claude/skills/typecard-set/SKILL.md': 'How to make a set.\n' }

describe('the agent kit', () => {
  it('is written whole into a vault that has none', async () => {
    const vault = memoryVault()
    expect(await hasKit(vault.io)).toBe(false)
    const result = await syncKit(vault.io, KIT)
    expect(result.written).toEqual(Object.keys(KIT).sort())
    expect(result.kept).toEqual([])
    expect(vault.files.get('AGENTS.md')).toBe(KIT['AGENTS.md'])
    expect(await hasKit(vault.io)).toBe(true)
  })

  it('does nothing when it is already up to date', async () => {
    const vault = memoryVault()
    await syncKit(vault.io, KIT)
    vault.writes.length = 0
    expect(await syncKit(vault.io, KIT)).toEqual({ written: [], kept: [] })
    expect(vault.writes).toEqual([])
  })

  it('replaces a file of its own when the app has a newer one', async () => {
    const vault = memoryVault()
    await syncKit(vault.io, KIT)
    const newer = { ...KIT, 'AGENTS.md': '# A vault, explained better\n' }
    const result = await syncKit(vault.io, newer)
    expect(result.written).toEqual(['AGENTS.md'])
    expect(vault.files.get('AGENTS.md')).toBe(newer['AGENTS.md'])
  })

  it('leaves alone a file the person has changed, now and on every later update', async () => {
    const vault = memoryVault()
    await syncKit(vault.io, KIT)
    vault.files.set('AGENTS.md', '# My own notes for agents\n')
    const newer = { ...KIT, 'AGENTS.md': '# A vault, explained better\n' }
    expect(await syncKit(vault.io, newer)).toEqual({ written: [], kept: ['AGENTS.md'] })
    const newest = { ...KIT, 'AGENTS.md': '# A vault, explained best\n' }
    expect(await syncKit(vault.io, newest)).toEqual({ written: [], kept: ['AGENTS.md'] })
    expect(vault.files.get('AGENTS.md')).toBe('# My own notes for agents\n')
  })

  it('leaves alone a file that was there before the kit', async () => {
    const vault = memoryVault({ 'AGENTS.md': '# Instructions I wrote long ago\n' })
    const result = await syncKit(vault.io, KIT)
    expect(result.kept).toEqual(['AGENTS.md'])
    expect(result.written).toEqual(['.claude/skills/typecard-set/SKILL.md'])
    expect(vault.files.get('AGENTS.md')).toBe('# Instructions I wrote long ago\n')
  })

  it('does not take changed line endings for an edit', async () => {
    const vault = memoryVault()
    await syncKit(vault.io, KIT)
    vault.files.set('AGENTS.md', KIT['AGENTS.md'].replace(/\n/g, '\r\n'))
    const newer = { ...KIT, 'AGENTS.md': '# A vault, explained better\n' }
    expect((await syncKit(vault.io, newer)).written).toEqual(['AGENTS.md'])
  })

  it('puts back a file that was deleted, when the kit next changes', async () => {
    const vault = memoryVault()
    await syncKit(vault.io, KIT)
    vault.files.delete('AGENTS.md')
    const newer = { ...KIT, extra: 'x\n' }
    expect((await syncKit(vault.io, newer)).written).toEqual(['AGENTS.md', 'extra'])
  })

  it('replaces nothing when its own record cannot be read', async () => {
    const vault = memoryVault()
    await syncKit(vault.io, KIT)
    vault.files.set(KIT_RECORD, 'not json')
    const newer = { ...KIT, 'AGENTS.md': '# A vault, explained better\n' }
    expect(await syncKit(vault.io, newer)).toEqual({ written: [], kept: ['AGENTS.md'] })
  })
})
