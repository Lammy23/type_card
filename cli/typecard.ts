import { existsSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { checkVault, describeReports, tally } from '../src/core/check.ts'
import { deckSchema, itemsSchema } from '../src/core/format.ts'
import { formatReference } from '../src/core/reference.ts'
import { folderFiles, setFolders } from './files.ts'

/**
 * The Type Card command line. It runs the app's own loader and checks over a
 * set, so that whoever wrote the set, a person or an agent, can find out
 * whether it will work before the app ever opens it.
 */
const HELP = `Type Card set tools

  typecard check [folder] [--json] [--strict]
      Check a set, or every set in a vault. The folder is one that holds a
      deck.json, or one that holds such folders. Left out, it is the folder
      the command is run from.
        --json    print the report as JSON
        --strict  count warnings as failures too
      Exits with 0 when nothing fails, 1 when something does, and 2 when
      there was nothing to check.

  typecard format
      Print the set format: every field, every kind of prompt, and what the
      checker looks for.

  typecard schema deck
  typecard schema items
      Print the JSON Schema for deck.json or for items.json.
`

export function main(argv: readonly string[]): number {
  const [command, ...rest] = argv
  const flags = new Set(rest.filter((arg) => arg.startsWith('--')))
  const args = rest.filter((arg) => !arg.startsWith('--'))

  if (command === 'check') return check(args[0] ?? '.', flags)
  if (command === 'format') return print(formatReference())
  if (command === 'schema' && (args[0] === 'deck' || args[0] === 'items')) {
    return print(JSON.stringify(args[0] === 'deck' ? deckSchema() : itemsSchema(), null, 2))
  }
  if (command === undefined || command === 'help' || command === '--help' || command === '-h') return print(HELP)
  process.stderr.write(`typecard: "${argv.join(' ')}" is not a command.\n\n${HELP}`)
  return 2
}

function print(text: string): number {
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`)
  return 0
}

function check(target: string, flags: ReadonlySet<string>): number {
  const unknown = [...flags].filter((flag) => flag !== '--json' && flag !== '--strict')
  if (unknown.length > 0) return fail(`check does not take ${unknown.join(', ')}. It takes --json and --strict.`)

  const folder = resolve(target)
  if (!existsSync(folder) || !statSync(folder).isDirectory()) return fail(`${folder} is not a folder.`)

  // A folder with a deck.json is one set. Any other is a vault of sets.
  const isSet = existsSync(join(folder, 'deck.json'))
  const sets = isSet
    ? [{ folder: basename(folder), files: folderFiles(folder) }]
    : setFolders(folder).map((name) => ({ folder: name, files: folderFiles(join(folder, name)) }))
  if (sets.length === 0) return fail(`${folder} has no deck.json, and no folder inside it has one. There is no set here to check.`)

  const reports = checkVault(sets)
  const totals = tally(reports)
  const failed = totals.error > 0 || (flags.has('--strict') && totals.warning > 0)
  if (flags.has('--json')) {
    print(JSON.stringify({ ok: !failed, errors: totals.error, warnings: totals.warning, notes: totals.note, sets: reports }, null, 2))
  } else {
    print(describeReports(reports))
  }
  return failed ? 1 : 0
}

function fail(message: string): number {
  process.stderr.write(`typecard: ${message}\n`)
  return 2
}

process.exitCode = main(process.argv.slice(2))
