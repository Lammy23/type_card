// Reading an Anki .apkg, for the scripts that turn an Anki deck into a set.
// It needs nothing beyond Node 24: the zip, zstd and SQLite readers are built in.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { inflateRawSync, zstdDecompressSync } from 'node:zlib'

/** The files in a zip archive, by name. Enough of the format for an .apkg. */
export function readZip(buffer) {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (end < 0) throw new Error('not a zip file')
  const count = buffer.readUInt16LE(end + 10)
  let at = buffer.readUInt32LE(end + 16)
  const files = new Map()
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('bad zip directory')
    const method = buffer.readUInt16LE(at + 10)
    const size = buffer.readUInt32LE(at + 20)
    const nameLength = buffer.readUInt16LE(at + 28)
    const extraLength = buffer.readUInt16LE(at + 30)
    const commentLength = buffer.readUInt16LE(at + 32)
    const local = buffer.readUInt32LE(at + 42)
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength)
    const dataStart = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28)
    const raw = buffer.subarray(dataStart, dataStart + size)
    if (method !== 0 && method !== 8) throw new Error(`unsupported zip method ${method} for ${name}`)
    files.set(name, method === 8 ? inflateRawSync(raw) : raw)
    at += 46 + nameLength + extraLength + commentLength
  }
  return files
}

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
export const unzstd = (data) => (data.subarray(0, 4).equals(ZSTD_MAGIC) ? zstdDecompressSync(data) : data)

/** Media names in order, from Anki's protobuf list: entries = 1 { name = 1 }. */
export function mediaNames(buffer) {
  const varint = (at) => {
    let value = 0
    let shift = 0
    for (;;) {
      const byte = buffer[at++]
      value |= (byte & 0x7f) << shift
      if (!(byte & 0x80)) return [value, at]
      shift += 7
    }
  }
  const names = []
  let at = 0
  while (at < buffer.length) {
    const [key, afterKey] = varint(at)
    const [length, start] = varint(afterKey)
    if (key !== ((1 << 3) | 2)) throw new Error('unexpected media list entry')
    const [nameKey, afterNameKey] = varint(start)
    const [nameLength, nameStart] = varint(afterNameKey)
    if (nameKey !== ((1 << 3) | 2)) throw new Error('unexpected media entry field')
    names.push(buffer.toString('utf8', nameStart, nameStart + nameLength))
    at = start + length
  }
  return names
}

export function readNotes(collection) {
  const dir = mkdtempSync(join(tmpdir(), 'typecard-anki-'))
  try {
    const file = join(dir, 'collection.sqlite')
    writeFileSync(file, collection)
    const db = new DatabaseSync(file, { readOnly: true })
    const rows = db.prepare('select flds from notes order by id').all()
    db.close()
    return rows.map((row) => String(row.flds).split('\x1f'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
