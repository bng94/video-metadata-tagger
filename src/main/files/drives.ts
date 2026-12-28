// Looks for files without stopping the app. Windows can take 20 seconds or more to give up on a network
// drive that's off, so each drive is asked once, in the background, and only waited on for a moment.

import { access } from 'node:fs/promises'
import { parse } from 'node:path'

/** Long enough for a sleeping network drive on a home network to answer, short enough to wait for. */
const WAIT_MS = 3000

type DriveState = 'there' | 'gone' | 'silent'

export interface Whereabouts {
  /** Not at their path any more, or on a drive that's gone. */
  missing: Set<string>
  /** On a drive that didn't answer in time, so they may still be there. */
  unknown: Set<string>
}

interface FinderOptions {
  /** Rejects when the path can't be reached. */
  check?: (path: string) => Promise<unknown>
  waitMs?: number
}

const wasDenied = (err: unknown) => ['EACCES', 'EPERM'].includes((err as NodeJS.ErrnoException)?.code ?? '')

/** Makes the lookup used by the app. Tests make their own, with drives that answer the way they need. */
export const createFinder = ({ check = access, waitMs = WAIT_MS }: FinderOptions = {}) => {
  /** Drives being asked right now, so a second scan doesn't ask the same one again. */
  const asking = new Map<string, Promise<DriveState>>()
  /** Drives that turned out to be gone, possibly after the wait was over. */
  const gone = new Set<string>()

  const ask = (root: string): Promise<DriveState> => {
    const current = asking.get(root)
    if (current) return current
    const answer = check(root)
      // A drive whose top folder is off limits is there all the same.
      .then((): DriveState => 'there', (err): DriveState => (wasDenied(err) ? 'there' : 'gone'))
      .then((state) => {
        if (state === 'gone') gone.add(root)
        else gone.delete(root)
        asking.delete(root)
        return state
      })
    asking.set(root, answer)
    return answer
  }

  const driveState = async (root: string): Promise<DriveState> => {
    let timer: NodeJS.Timeout | undefined
    const tooLong = new Promise<DriveState>((done) => {
      timer = setTimeout(() => done(gone.has(root) ? 'gone' : 'silent'), waitMs)
    })
    try {
      return await Promise.race([ask(root), tooLong])
    } finally {
      clearTimeout(timer)
    }
  }

  return async (paths: string[]): Promise<Whereabouts> => {
    const missing = new Set<string>()
    const unknown = new Set<string>()
    const byDrive = new Map<string, string[]>()
    for (const p of paths) {
      const root = parse(p).root.toLowerCase()
      byDrive.set(root, [...(byDrive.get(root) ?? []), p])
    }
    await Promise.all(
      [...byDrive].map(async ([root, files]) => {
        const state = await driveState(root)
        if (state === 'silent') files.forEach((p) => unknown.add(p))
        else if (state === 'gone') files.forEach((p) => missing.add(p))
        else await Promise.all(files.map((p) => check(p).catch(() => missing.add(p))))
      }),
    )
    return { missing, unknown }
  }
}

export const findMissing = createFinder()
