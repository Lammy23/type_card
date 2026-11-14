import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'vite'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * The command-line tool as one JavaScript file with nothing to install: the
 * checker and everything of the app's core that it uses. This is the file
 * the app writes into a vault as `.typecard/typecard.mjs`, so that an agent
 * working there can check a set with Node alone.
 */
export async function bundleCli(): Promise<string> {
  const result = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    // The whole of it goes into the one file, the app's own modules and all.
    ssr: { noExternal: true },
    build: {
      ssr: join(root, 'cli', 'typecard.ts'),
      write: false,
      minify: false,
      target: 'node20',
      rolldownOptions: { output: { format: 'es', codeSplitting: false } },
    },
  })
  const outputs = Array.isArray(result) ? result : [result]
  const chunks = outputs.flatMap((output) => ('output' in output ? output.output : [])).filter((file) => file.type === 'chunk')
  if (chunks.length !== 1) throw new Error(`expected the command-line tool to bundle into one file, and got ${chunks.length}`)
  return `// Type Card's set checker. The app wrote this file and replaces it when it updates.\n// Run it with Node:  node .typecard/typecard.mjs check <set-folder>\n${chunks[0].code}`
}

/**
 * Lets the app import the bundled tool as text: `import cli from 'virtual:typecard-cli'`.
 * It is bundled once, when it is first asked for.
 */
export function cliBundle(): Plugin {
  const id = 'virtual:typecard-cli'
  let bundled: Promise<string> | null = null
  return {
    name: 'typecard-cli',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    async load(resolved) {
      if (resolved !== `\0${id}`) return null
      bundled ??= bundleCli()
      return `export default ${JSON.stringify(await bundled)}`
    },
  }
}
