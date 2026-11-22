import { hashText } from '../core/study/hash.ts'

/**
 * The agent kit: the files that let an agent opened in a vault folder know
 * what it is looking at. `AGENTS.md` at the top, a skill under `.claude`, and
 * the checker and schemas in the app's own `.typecard` folder.
 *
 * The app keeps these files up to date, and it never writes over something
 * the person wrote. It tells the two apart by remembering a fingerprint of
 * each file as it wrote it: a file that still matches is the app's own and
 * may be replaced, and one that does not has been changed and is left alone.
 */

/** Reading and writing text files in a vault, by a path inside it. */
export interface KitIO {
  /** The file's text, or null when there is no such file. */
  read(path: string): Promise<string | null>
  write(path: string, text: string): Promise<void>
}

/** Where the fingerprints are kept. Its presence is what says a vault has the kit. */
export const KIT_RECORD = '.typecard/kit.json'

interface KitRecord {
  /** A fingerprint of the whole kit as it was last brought up to date. */
  kit: string
  /** Each file the app wrote, by path, with the fingerprint of what it wrote. */
  files: Record<string, string>
}

export interface KitResult {
  /** Files written or replaced this time. */
  written: string[]
  /** Files left alone because someone changed them, or they were there before the app's. */
  kept: string[]
}

/** Line endings are set aside: a sync tool or Git may change them without anyone editing the file. */
const stamp = (text: string) => hashText(text.replace(/\r\n/g, '\n'))

const stampOfKit = (files: Readonly<Record<string, string>>) =>
  hashText(JSON.stringify(Object.keys(files).sort().map((path) => [path, stamp(files[path])])))

async function readRecord(io: KitIO): Promise<KitRecord | null> {
  const text = await io.read(KIT_RECORD)
  if (text === null) return null
  try {
    const parsed = JSON.parse(text) as Partial<KitRecord> | null
    const files = parsed && typeof parsed.files === 'object' && parsed.files !== null ? parsed.files : {}
    return { kit: typeof parsed?.kit === 'string' ? parsed.kit : '', files }
  } catch {
    // A damaged record means no file can be shown to be the app's own, so none is replaced.
    return { kit: '', files: {} }
  }
}

/** Whether the kit was ever written into this vault. */
export async function hasKit(io: KitIO): Promise<boolean> {
  return (await readRecord(io)) !== null
}

/**
 * Bring the vault's kit up to date with `files`, which maps each path inside
 * the vault to the text that belongs there. A missing file is written. A file
 * the app wrote and nobody changed is replaced. Anything else is kept.
 */
export async function syncKit(io: KitIO, files: Readonly<Record<string, string>>): Promise<KitResult> {
  const record = await readRecord(io)
  const whole = stampOfKit(files)
  // Nothing in the kit has changed since it was last brought up to date here.
  if (record?.kit === whole) return { written: [], kept: [] }

  const result: KitResult = { written: [], kept: [] }
  const next: KitRecord = { kit: whole, files: {} }
  for (const path of Object.keys(files).sort()) {
    const wanted = files[path]
    const found = await io.read(path)
    const mine = record?.files[path]
    if (found !== null && stamp(found) === stamp(wanted)) {
      next.files[path] = stamp(wanted)
    } else if (found === null || (mine !== undefined && stamp(found) === mine)) {
      await io.write(path, wanted)
      next.files[path] = stamp(wanted)
      result.written.push(path)
    } else {
      result.kept.push(path)
    }
  }
  await io.write(KIT_RECORD, `${JSON.stringify(next, null, 2)}\n`)
  return result
}
