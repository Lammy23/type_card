/**
 * A set's two files as text, in the one layout every writer uses: the app's
 * editor, the MCP server and an agent following the skill. deck.json is
 * indented. items.json has one item on each line, so a change to one item is
 * a change to one line, and a hand edit, an agent edit and an app edit do not
 * fight over formatting.
 */

export function deckJsonText(deck: unknown): string {
  return `${JSON.stringify(deck, null, 2)}\n`
}

export function itemsJsonText(items: readonly unknown[]): string {
  return `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`
}
