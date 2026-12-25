// Reads and writes Microsoft's "Xtra" box in MP4/M4V files.
//
// Windows Explorer reads Directors, Producers, Writers, Subtitle, Publisher and
// Parental rating for MP4 files from this box (moov > udta > Xtra), not from the
// iTunes-style tags ffmpeg writes. Layout, worked out from a file Windows edited:
//
//   Xtra box payload = entries, each:
//     u32 BE  entry size (including this field)
//     u32 BE  name length
//     ASCII   name, e.g. "WM/Director"
//     u32 BE  value count
//     values, each:
//       u32 BE  value size (including this field and the type)
//       u16 BE  type (8 = UTF-16LE string)
//       UTF-16LE text + 2-byte null terminator
//
// Only the moov box is loaded into memory, so multi-GB files are fine. Writing is
// only done when moov is the last top-level box (ffmpeg's default output), so
// growing moov never shifts the media data the file's offsets point to.

import { closeSync, ftruncateSync, fstatSync, openSync, readSync, writeSync } from 'node:fs'

type Box = { type: string; start: number; size: number; end: number; header: number }

/** Lists top-level boxes using only their headers (handles 64-bit sizes). */
const topLevelBoxes = (fd: number, fileSize: number): Box[] => {
  const out: Box[] = []
  const head = Buffer.alloc(16)
  let pos = 0
  while (pos + 8 <= fileSize) {
    readSync(fd, head, 0, 16, pos)
    let size = head.readUInt32BE(0)
    const type = head.toString('latin1', 4, 8)
    let header = 8
    if (size === 1) {
      size = Number(head.readBigUInt64BE(8))
      header = 16
    } else if (size === 0) {
      size = fileSize - pos
    }
    if (size < header || pos + size > fileSize) break
    out.push({ type, start: pos, size, end: pos + size, header })
    pos += size
  }
  return out
}

const childBoxes = (buf: Buffer, start: number, end: number): Box[] => {
  const out: Box[] = []
  let pos = start
  while (pos + 8 <= end) {
    const size = buf.readUInt32BE(pos)
    const type = buf.toString('latin1', pos + 4, pos + 8)
    if (size < 8 || pos + size > end) break
    out.push({ type, start: pos, size, end: pos + size, header: 8 })
    pos += size
  }
  return out
}

const makeBox = (type: string, payload: Buffer): Buffer => {
  const header = Buffer.alloc(8)
  header.writeUInt32BE(8 + payload.length, 0)
  header.write(type, 4, 'latin1')
  return Buffer.concat([header, payload])
}

const encodeEntry = (name: string, values: string[]): Buffer => {
  const nameBuf = Buffer.from(name, 'latin1')
  const body = Buffer.concat(
    values.map((text) => {
      const str = Buffer.from(text + '\0', 'utf16le')
      const head = Buffer.alloc(6)
      head.writeUInt32BE(6 + str.length, 0)
      head.writeUInt16BE(8, 4)
      return Buffer.concat([head, str])
    }),
  )
  const head = Buffer.alloc(12 + nameBuf.length)
  head.writeUInt32BE(head.length + body.length, 0)
  head.writeUInt32BE(nameBuf.length, 4)
  nameBuf.copy(head, 8)
  head.writeUInt32BE(values.length, 8 + nameBuf.length)
  return Buffer.concat([head, body])
}

/** Splits an Xtra payload into raw entries keyed by name, keeping their order. */
const parseEntries = (payload: Buffer): Map<string, Buffer> => {
  const entries = new Map<string, Buffer>()
  let pos = 0
  while (pos + 12 <= payload.length) {
    const size = payload.readUInt32BE(pos)
    const nameLen = payload.readUInt32BE(pos + 4)
    if (size < 12 + nameLen || pos + size > payload.length) break
    entries.set(payload.toString('latin1', pos + 8, pos + 8 + nameLen), payload.subarray(pos, pos + size))
    pos += size
  }
  return entries
}

const decodeEntry = (entry: Buffer): string[] => {
  const nameLen = entry.readUInt32BE(4)
  let pos = 8 + nameLen
  const count = entry.readUInt32BE(pos)
  pos += 4
  const values: string[] = []
  for (let i = 0; i < count && pos + 6 <= entry.length; i++) {
    const size = entry.readUInt32BE(pos)
    if (size < 6) break
    if (entry.readUInt16BE(pos + 4) === 8) {
      values.push(entry.toString('utf16le', pos + 6, pos + size).replace(/\0+$/, ''))
    }
    pos += size
  }
  return values
}

type Moov = { box: Box; data: Buffer; isLast: boolean }

const loadMoov = (fd: number): Moov | undefined => {
  const fileSize = fstatSync(fd).size
  const top = topLevelBoxes(fd, fileSize)
  const box = top.find((b) => b.type === 'moov')
  if (!box || box.header !== 8 || box.size > 512 * 1024 * 1024) return undefined
  const data = Buffer.alloc(box.size)
  readSync(fd, data, 0, box.size, box.start)
  return { box, data, isLast: box === top[top.length - 1] && box.end === fileSize }
}

/** The raw entries in the file's Xtra box, by name. Empty when there are none or the file can't be read. */
const readEntries = (file: string): Map<string, Buffer> => {
  const none = new Map<string, Buffer>()
  let fd: number | undefined
  try {
    fd = openSync(file, 'r')
    const moov = loadMoov(fd)
    if (!moov) return none
    const udta = childBoxes(moov.data, 8, moov.data.length).find((b) => b.type === 'udta')
    if (!udta) return none
    const xtra = childBoxes(moov.data, udta.start + 8, udta.end).find((b) => b.type === 'Xtra')
    return xtra ? parseEntries(moov.data.subarray(xtra.start + 8, xtra.end)) : none
  } catch {
    // Unreadable file: the "Now" column just shows nothing.
    return none
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

/** Reads the WM/* string values stored in the file's Xtra box. */
export const readXtra = (file: string): Record<string, string[]> =>
  Object.fromEntries([...readEntries(file)].map(([name, entry]) => [name, decodeEntry(entry)]))

interface WriteXtraOptions {
  file: string
  values: Record<string, string[]>
  /** Another file whose entries are copied over first, as they are: not only text, also star ratings and dates. */
  carryFrom?: string
}

/**
 * Sets WM/* entries in the file's Xtra box; an empty list removes the entry.
 * Entries not named in `values` are kept. Returns false (and changes nothing)
 * when the file layout isn't one this function can safely edit.
 */
export const writeXtra = ({ file, values, carryFrom }: WriteXtraOptions): boolean => {
  const carried = carryFrom ? readEntries(carryFrom) : new Map<string, Buffer>()
  if (!carried.size && !Object.keys(values).length) return true
  const fd = openSync(file, 'r+')
  try {
    const moov = loadMoov(fd)
    if (!moov || !moov.isLast) return false
    const data = moov.data

    const moovKids = childBoxes(data, 8, data.length)
    const udta = moovKids.find((b) => b.type === 'udta')
    const udtaKids = udta ? childBoxes(data, udta.start + 8, udta.end) : []
    const oldXtra = udtaKids.find((b) => b.type === 'Xtra')

    const entries = oldXtra ? parseEntries(data.subarray(oldXtra.start + 8, oldXtra.end)) : new Map<string, Buffer>()
    for (const [name, entry] of carried) entries.set(name, entry)
    for (const [name, list] of Object.entries(values)) {
      const clean = list.map((v) => v.trim()).filter(Boolean)
      if (clean.length) entries.set(name, encodeEntry(name, clean))
      else entries.delete(name)
    }
    const newXtra = entries.size ? makeBox('Xtra', Buffer.concat([...entries.values()])) : Buffer.alloc(0)

    const newUdta = makeBox(
      'udta',
      Buffer.concat([...udtaKids.filter((b) => b.type !== 'Xtra').map((b) => data.subarray(b.start, b.end)), newXtra]),
    )
    const newMoov = makeBox(
      'moov',
      Buffer.concat([...moovKids.filter((b) => b.type !== 'udta').map((b) => data.subarray(b.start, b.end)), newUdta]),
    )

    ftruncateSync(fd, moov.box.start)
    writeSync(fd, newMoov, 0, newMoov.length, moov.box.start)
    return true
  } finally {
    closeSync(fd)
  }
}
