import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { SetFiles } from '../src/core/sets/check.ts'

/**
 * A set's folder on disk. A file is only found under the exact name it has,
 * capitals included: Windows would open `img/JP.svg` for `img/jp.svg`, and
 * the same vault synced to another machine would not.
 */
export function folderFiles(folder: string): SetFiles {
  const listings = new Map<string, Set<string>>()
  const names = (dir: string): Set<string> => {
    let found = listings.get(dir)
    if (!found) {
      try {
        found = new Set(readdirSync(dir))
      } catch {
        found = new Set()
      }
      listings.set(dir, found)
    }
    return found
  }
  const locate = (relative: string): string | null => {
    let at = folder
    for (const part of relative.split('/')) {
      if (!names(at).has(part)) return null
      at = join(at, part)
    }
    return statSync(at).isFile() ? at : null
  }
  return {
    text(relative) {
      const file = locate(relative)
      return file === null ? null : readFileSync(file, 'utf8').replace(/^﻿/, '')
    },
    bytes(relative) {
      const file = locate(relative)
      return file === null ? null : readFileSync(file)
    },
  }
}

/** The folders directly inside a vault that hold a set, in name order. The app's own folders are left out. */
export function setFolders(vault: string): string[] {
  return readdirSync(vault, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && existsSync(join(vault, entry.name, 'deck.json')))
    .map((entry) => entry.name)
    .sort()
}
