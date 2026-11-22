/**
 * Writes the format reference and the two JSON Schemas out as files, from the
 * lists in src/core/format/format.ts. Run it with `npm run format-docs` after the
 * format changes. A test fails while the files on disk are out of date.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generatedFiles } from '../src/core/format/generated.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
for (const [path, content] of Object.entries(generatedFiles())) {
  const file = join(root, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
  console.log(`wrote ${path}`)
}
