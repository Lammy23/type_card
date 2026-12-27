import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The version is written once, in package.json, so that `npm version patch`
 * changes it everywhere the program uses it.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const json = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as { version: string }

describe('the version', () => {
  it('is read from package.json by the installer', () => {
    expect(json('src-tauri/tauri.conf.json').version).toBe('../package.json')
  })

  it('is read from package.json by the MCP server', () => {
    const hello = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } } })
    const done = spawnSync(process.execPath, [join(root, 'cli', 'typecard.ts'), 'mcp', root], { input: `${hello}\n`, encoding: 'utf8' })
    expect(JSON.parse(done.stdout).result.serverInfo.version).toBe(json('package.json').version)
    expect(readFileSync(join(root, 'cli', 'typecard.ts'), 'utf8')).not.toMatch(/version: '\d/)
  })
})
