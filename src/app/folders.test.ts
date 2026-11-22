import { describe, expect, it } from 'vitest'
import { groupId, groupNamed, groupNameProblem, groupOf, isFolded, sidebarOrder, sidebarTree, GROUP_NAME_MAX } from './folders.ts'

const rows = ['bones', 'elements', 'gases', 'skull', 'tables'].map((id) => ({ id }))
const groups: Record<string, string> = { elements: 'Chemistry', gases: 'Chemistry', bones: 'Anatomy', skull: 'Anatomy' }
const tree = sidebarTree(rows, (id) => groups[id])

describe('folders in the sidebar', () => {
  it('puts each set under its folder, folders in name order, then the sets in none', () => {
    expect(tree.groups.map((group) => [group.name, group.rows.map((row) => row.id)])).toEqual([
      ['Anatomy', ['bones', 'skull']],
      ['Chemistry', ['elements', 'gases']],
    ])
    expect(tree.loose.map((row) => row.id)).toEqual(['tables'])
  })

  it('walks each folder, then its sets unless it is folded', () => {
    expect(sidebarOrder(tree, new Set(), 'tables')).toEqual(['group:Anatomy', 'bones', 'skull', 'group:Chemistry', 'elements', 'gases', 'tables'])
    expect(sidebarOrder(tree, new Set(['Chemistry']), 'tables')).toEqual(['group:Anatomy', 'bones', 'skull', 'group:Chemistry', 'tables'])
  })

  it('never hides the set that is open', () => {
    expect(isFolded(tree.groups[1], new Set(['Chemistry']), 'gases')).toBe(false)
    expect(sidebarOrder(tree, new Set(['Chemistry']), 'gases')).toContain('gases')
  })

  it('names a folder\'s line so it is never taken for a set', () => {
    expect(groupOf(groupId('Chemistry'))).toBe('Chemistry')
    expect(groupOf('elements')).toBeNull()
  })
})

describe('a folder\'s name', () => {
  it('cannot be empty or overlong', () => {
    expect(groupNameProblem('  ')).toMatch(/Give the folder a name/)
    expect(groupNameProblem('x'.repeat(GROUP_NAME_MAX + 1))).toMatch(/40 characters/)
    expect(groupNameProblem('Chemistry')).toBeNull()
  })

  it('finds a folder there already whatever its capitals', () => {
    expect(groupNamed(' chemistry ', ['Anatomy', 'Chemistry'])).toBe('Chemistry')
    expect(groupNamed('Physics', ['Anatomy', 'Chemistry'])).toBe('Physics')
  })
})
