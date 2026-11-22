import { deckSchema, itemsSchema } from './format.ts'
import { formatReference } from './reference.ts'

/**
 * The files that are written out from the format's lists, by the path they
 * are kept at in the repository. A vault gets the same three, so an agent or
 * an editor opened there can read them.
 */
export function generatedFiles(): Record<string, string> {
  return {
    'docs/format.md': formatReference(),
    'schema/deck.schema.json': `${JSON.stringify(deckSchema(), null, 2)}\n`,
    'schema/items.schema.json': `${JSON.stringify(itemsSchema(), null, 2)}\n`,
  }
}
