import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Puts a copy of Node in `src-tauri/node`, which the Windows installer
 * carries, so that a chat app can start a vault's MCP server on a computer
 * that has no Node of its own. The copy is the Node that runs this script:
 * the one the app is built and tested with.
 *
 * It runs before every build and does nothing when the copy is up to date.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const folder = join(root, 'src-tauri', 'node')
const target = join(folder, 'node.exe')

// Only the Windows installer carries Node (see src-tauri/tauri.windows.conf.json).
if (process.platform !== 'win32') process.exit(0)

const major = Number(process.versions.node.split('.')[0])
if (major < 24) {
  console.error(`The app carries the Node that builds it, and this is Node ${process.version}. It needs Node 24 or later.`)
  process.exit(1)
}

const source = process.execPath
const fresh = (() => {
  try {
    const have = statSync(target)
    const want = statSync(source)
    return have.size === want.size && have.mtimeMs >= want.mtimeMs
  } catch {
    return false
  }
})()

if (!fresh) {
  mkdirSync(folder, { recursive: true })
  copyFileSync(source, target)
  console.log(`Copied Node ${process.version} into the app, from ${source}`)
}

const readme = join(folder, 'README.txt')
const about = [
  `node.exe is Node.js ${process.version}, from https://nodejs.org.`,
  "Type Card carries it so that chat apps can start a vault's MCP server on a computer without Node.",
  '',
  'Node.js is MIT licensed. Its license, and the licenses of what it includes, are at',
  `https://github.com/nodejs/node/blob/${process.version}/LICENSE`,
  '',
].join('\r\n')
// Written only when it changes, so that the app is not built again for nothing.
if (!existsSync(readme) || readFileSync(readme, 'utf8') !== about) writeFileSync(readme, about)
