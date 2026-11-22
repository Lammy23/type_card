import cli from 'virtual:typecard-cli'
import { deckSchema, itemsSchema } from '../core/format/format.ts'
import { formatReference } from '../core/format/reference.ts'
import { exampleFiles } from './examples.ts'

/** Everything under the repository's kit/ folder, as text. */
const sources = import.meta.glob<string>('../../kit/**/*', { query: '?raw', import: 'default', eager: true })

/** Where the skill goes in a vault. Claude Code looks for skills here by itself. */
export const SKILL_FOLDER = '.claude/skills/typecard-set'

/**
 * The agent kit as it is written into a vault: each path inside the vault,
 * with the text that belongs there.
 *
 * - `AGENTS.md` tells any agent opened in the folder what a vault is.
 * - The skill tells it how to make a set, with the format and two worked examples.
 * - `.typecard/typecard.mjs` is the checker, which needs only Node.
 * - `.typecard/schema` is for editors, and for agents that validate as they write.
 */
export function kitFiles(): Record<string, string> {
  const examples = [...new Set(exampleFiles().map((file) => file.path.split('/')[0]))].sort()
  const files: Record<string, string> = {}
  for (const [key, raw] of Object.entries(sources)) {
    const path = key.replace(/^(?:\.\.\/)+kit\//, '')
    // Git may have checked the file out with either kind of line ending. A vault gets one kind.
    const text = raw.replace(/\r\n/g, '\n')
    if (path === 'AGENTS.md') files['AGENTS.md'] = text.replace('{{examples}}', examples.map((folder) => `\`${folder}\``).join(', '))
    else if (path.startsWith('skill/')) files[`${SKILL_FOLDER}/${path.slice('skill/'.length)}`] = text
  }
  files[`${SKILL_FOLDER}/format.md`] = formatReference()
  files['.typecard/typecard.mjs'] = cli
  files['.typecard/schema/deck.schema.json'] = `${JSON.stringify(deckSchema(), null, 2)}\n`
  files['.typecard/schema/items.schema.json'] = `${JSON.stringify(itemsSchema(), null, 2)}\n`
  return files
}
