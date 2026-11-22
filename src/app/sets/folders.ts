/**
 * Folders in the sidebar. A folder is a name a set is kept under, chosen in
 * the app and stored with the set's other options in the vault. Nothing
 * moves on disk, so agents and the vault's MCP server see the same sets as
 * before. A folder is there while a set is in it, the way a folder in Git is.
 *
 * In code a folder is a "group", so it is not taken for a set's folder on disk.
 */

/** The id of a folder's line in the sidebar. Set ids never start this way. */
export const GROUP_PREFIX = 'group:'

export function groupId(name: string): string {
  return GROUP_PREFIX + name
}

/** The folder a sidebar id names, or null for Today or a set. */
export function groupOf(id: string): string | null {
  return id.startsWith(GROUP_PREFIX) ? id.slice(GROUP_PREFIX.length) : null
}

/** What the sidebar shows under Sets: its folders, each with its sets, then the sets in no folder. */
export interface SidebarTree<R> {
  groups: { name: string; rows: R[] }[]
  loose: R[]
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })

/** The sets by folder. Folders come in name order; the sets keep the order they are given in. */
export function sidebarTree<R extends { id: string }>(rows: readonly R[], groupOfSet: (id: string) => string | undefined): SidebarTree<R> {
  const groups = new Map<string, R[]>()
  const loose: R[] = []
  for (const row of rows) {
    const group = groupOfSet(row.id)
    if (!group) loose.push(row)
    else groups.set(group, [...(groups.get(group) ?? []), row])
  }
  return {
    groups: [...groups.keys()].sort(byName).map((name) => ({ name, rows: groups.get(name) ?? [] })),
    loose,
  }
}

/** Whether a folder's sets are out of sight. One holding the open set never is. */
export function isFolded(group: { name: string; rows: readonly { id: string }[] }, folded: ReadonlySet<string>, open: string): boolean {
  return folded.has(group.name) && !group.rows.some((row) => row.id === open)
}

/** The lines Up and Down walk, top to bottom: each folder, then its sets unless it is folded, then the sets in no folder. */
export function sidebarOrder(tree: SidebarTree<{ id: string }>, folded: ReadonlySet<string>, open: string): string[] {
  return [
    ...tree.groups.flatMap((group) => [groupId(group.name), ...(isFolded(group, folded, open) ? [] : group.rows.map((row) => row.id))]),
    ...tree.loose.map((row) => row.id),
  ]
}

/** The longest a folder's name may be. */
export const GROUP_NAME_MAX = 40

/** What is wrong with a name for a folder, or null if it will do. */
export function groupNameProblem(name: string): string | null {
  const trimmed = name.trim()
  if (trimmed === '') return 'Give the folder a name.'
  if (trimmed.length > GROUP_NAME_MAX) return `Keep the name to ${GROUP_NAME_MAX} characters.`
  return null
}

/** The folder a typed name means: one there already, whatever its capitals, or a new one as typed. */
export function groupNamed(name: string, existing: readonly string[]): string {
  const trimmed = name.trim()
  return existing.find((group) => group.localeCompare(trimmed, undefined, { sensitivity: 'accent' }) === 0) ?? trimmed
}

const FOLDED_KEY = 'typecard.folded'

/** The folders folded in this vault's sidebar. It is how this computer shows the vault, so it is kept here, not in the vault. */
export function foldedGroups(vault: string): Set<string> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '{}')
    const mine = all && typeof all === 'object' ? (all as Record<string, unknown>)[vault] : undefined
    return new Set(Array.isArray(mine) ? mine.filter((name): name is string => typeof name === 'string') : [])
  } catch {
    return new Set()
  }
}

export function keepFoldedGroups(vault: string, folded: ReadonlySet<string>): void {
  try {
    const all = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '{}') as Record<string, string[]>
    all[vault] = [...folded]
    localStorage.setItem(FOLDED_KEY, JSON.stringify(all))
  } catch {
    // Folded folders open again next time. Nothing else is lost.
  }
}
