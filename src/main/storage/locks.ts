import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { open, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import type { LockImport } from '@/types'
import { dataPath } from '@main/config'
import { findMissing } from '@main/files/drives'

/**
 * Locked files, kept in the app's data folder (not next to the videos), so they survive
 * an uninstall that leaves app data behind. Each lock remembers the path plus a fingerprint,
 * so a file renamed or moved outside the app is still recognised.
 */
interface LockEntry {
  path: string
  name: string
  size: number
  /** sha1 of the size plus the first and last MiB. */
  fp: string
  lockedAt: string
}

interface LockFile {
  app: 'video-metadata-tagger'
  version: 1
  locks: LockEntry[]
}

const SAMPLE = 1024 * 1024
const file = () => dataPath('locks')

/** Windows and macOS paths aren't case-sensitive. */
const key = (p: string) => (process.platform === 'linux' ? p : p.toLowerCase())

let cache: LockEntry[] | undefined

/**
 * Runs changes to the lock list one after another. Locking reads the video first, which takes a moment on
 * a network drive, so a second lock clicked meanwhile would otherwise save over the first.
 */
let last: Promise<unknown> = Promise.resolve()
const inTurn = <T>(change: () => Promise<T>): Promise<T> => {
  const next = last.then(change)
  last = next.catch(() => undefined)
  return next
}

const parse = (text: string): LockEntry[] => {
  let data: Partial<LockFile> | null = null
  try {
    data = JSON.parse(text)
  } catch {
    // Damaged, or not JSON at all: told the same way as any other wrong file.
  }
  if (data?.app !== 'video-metadata-tagger' || !Array.isArray(data.locks)) throw new Error("This isn't a locks file from Video Metadata Tagger, or it's damaged.")
  return data.locks.filter(
    (l): l is LockEntry => typeof l?.path === 'string' && typeof l.size === 'number' && typeof l.fp === 'string',
  )
}

const load = async (): Promise<LockEntry[]> => {
  if (cache) return cache
  try {
    cache = existsSync(file()) ? parse(await readFile(file(), 'utf8')) : []
  } catch {
    // A damaged file shouldn't stop the app; it's replaced on the next save.
    cache = []
  }
  return cache
}

const serialise = (locks: LockEntry[]) => JSON.stringify({ app: 'video-metadata-tagger', version: 1, locks } satisfies LockFile, null, 2)

const save = async (locks: LockEntry[]): Promise<void> => {
  cache = locks
  const tmp = file() + '.tmp'
  await writeFile(tmp, serialise(locks))
  await rename(tmp, file())
}

const fingerprint = async (path: string, size: number): Promise<string> => {
  const hash = createHash('sha1').update(String(size))
  const fh = await open(path, 'r')
  try {
    const read = async (pos: number) => {
      const buf = Buffer.alloc(Math.min(SAMPLE, size))
      const { bytesRead } = await fh.read(buf, 0, buf.length, pos)
      hash.update(buf.subarray(0, bytesRead))
    }
    await read(0)
    if (size > SAMPLE) await read(Math.max(SAMPLE, size - SAMPLE))
  } finally {
    await fh.close()
  }
  return hash.digest('hex')
}

/**
 * Which of these files are locked. A lock whose path no longer exists is looked for among
 * the other files (same size, then same fingerprint); when found, it follows the file.
 * When its drive doesn't answer, a matching file counts as locked but the lock stays where it is.
 */
export const lockStatus = (paths: string[]): Promise<string[]> => inTurn(() => findLocked(paths))

const findLocked = async (paths: string[]): Promise<string[]> => {
  const locks = await load()
  const byPath = new Map(locks.map((l) => [key(l.path), l]))
  const locked = paths.filter((p) => byPath.has(key(p)))

  const { missing, unknown } = await findMissing(locks.map((l) => l.path))
  const lost = locks.filter((l) => missing.has(l.path))
  const unsure = locks.filter((l) => unknown.has(l.path))
  if (lost.length || unsure.length) {
    const sizes = new Set([...lost, ...unsure].map((l) => l.size))
    let wasMoved = false
    for (const p of paths) {
      if (byPath.has(key(p))) continue
      const size = await stat(p).then((s) => s.size).catch(() => -1)
      if (!sizes.has(size)) continue
      const fp = await fingerprint(p, size).catch(() => '')
      const isSame = (l: LockEntry) => l.size === size && l.fp === fp
      const at = lost.findIndex(isSame)
      if (at < 0) {
        if (unsure.some(isSame)) locked.push(p)
        continue
      }
      const [hit] = lost.splice(at, 1)
      hit.path = p
      hit.name = basename(p)
      locked.push(p)
      wasMoved = true
    }
    if (wasMoved) await save(locks)
  }
  return locked
}

export const setLocks = (paths: string[], shouldLock: boolean): Promise<void> => inTurn(() => changeLocks(paths, shouldLock))

const changeLocks = async (paths: string[], shouldLock: boolean): Promise<void> => {
  const keys = new Set(paths.map(key))
  const kept = (await load()).filter((l) => !keys.has(key(l.path)))
  if (shouldLock) {
    for (const p of paths) {
      const { size } = await stat(p)
      kept.push({ path: p, name: basename(p), size, fp: await fingerprint(p, size), lockedAt: new Date().toISOString() })
    }
  }
  await save(kept)
}

export const lockCount = async () => (await load()).length

export const exportLocks = async (to: string): Promise<number> => {
  const locks = await load()
  await writeFile(to, serialise(locks))
  return locks.length
}

/** Adds the locks in a file to the ones already here. Same path: the newer lock wins. */
export const importLocks = (from: string): Promise<LockImport> => inTurn(() => addLocks(from))

const addLocks = async (from: string): Promise<LockImport> => {
  const incoming = parse(await readFile(from, 'utf8'))
  const locks = [...(await load())]
  const byPath = new Map(locks.map((l, i) => [key(l.path), i]))
  let added = 0
  for (const l of incoming) {
    const i = byPath.get(key(l.path))
    if (i === undefined) {
      byPath.set(key(l.path), locks.push(l) - 1)
      added++
    } else if (l.lockedAt > locks[i].lockedAt) locks[i] = l
  }
  await save(locks)
  return { added, total: locks.length }
}
