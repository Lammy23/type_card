/**
 * The example sets that ship with the app: every file under the repository's
 * decks/ folder, as an address the app can fetch. They are copied into a new
 * vault, and they are the whole "vault" of the browser preview.
 */
// no-inline: a small file would otherwise be handed over as a rewritten copy of
// itself inside a data: address, and a vault should get the file exactly as it is.
const files = import.meta.glob<string>('../../decks/**/*', { query: '?url&no-inline', import: 'default', eager: true })

export interface ExampleFile {
  /** Path inside a vault, such as `flags/img/jp.svg`. */
  path: string
  url: string
}

export function exampleFiles(): ExampleFile[] {
  return Object.entries(files).map(([key, url]) => ({ path: key.replace(/^(?:\.\.\/)+decks\//, ''), url }))
}
