// Works out why a file couldn't be changed, so the dialog can say what to do about it.
// Windows gives the same "not permitted" error for a file that's open and one that's protected,
// so the file and its folder are tried to tell them apart.

import { existsSync } from 'node:fs'
import { access, open, rm, stat } from 'node:fs/promises'
import { join, parse } from 'node:path'
import type { FailureReason } from '@/types'

/** A problem trying again can't solve: something about the file has to change in the app first. */
export class NeedsFixError extends Error {}

export interface Failure {
  reason: FailureReason
  message: string
}

const OFFLINE: Failure = { reason: 'offline', message: "The drive can't be reached. Check that it's connected, then try again." }
const BUSY: Failure = { reason: 'busy', message: 'The file is in use. Close it in any player, Jellyfin or Explorer, then try again.' }
const DENIED: Failure = { reason: 'denied', message: "Windows doesn't allow changes here. Check the permissions of the file and its folder, then try again." }
const READ_ONLY: Failure = { reason: 'denied', message: 'The file is read-only. Turn that off in its Windows Properties, then try again.' }
const FULL: Failure = { reason: 'other', message: "The drive doesn't have enough free space. Free some up, then try again." }
const GONE: Failure = { reason: 'other', message: "The file is no longer there. If it was moved or renamed, click Done, then Rescan." }

const codeOf = (err: unknown) => (err as NodeJS.ErrnoException | undefined)?.code ?? ''
const isAccessCode = (code: string) => code === 'EPERM' || code === 'EACCES'

/** The drive or network share a path is on can't be opened. */
export const isDriveGone = (path: string): boolean => !existsSync(parse(path).root)

/** The error from opening the file for writing, which changes nothing in it. */
const openError = async (path: string): Promise<string> => {
  try {
    await (await open(path, 'r+')).close()
    return ''
  } catch (err) {
    return codeOf(err)
  }
}

const canWriteIn = async (dir: string): Promise<boolean> => {
  const probe = join(dir, `.${process.pid}.vmt-tmp`)
  try {
    await (await open(probe, 'wx')).close()
    return true
  } catch (err) {
    return !isAccessCode(codeOf(err))
  } finally {
    await rm(probe, { force: true }).catch(() => undefined)
  }
}

/** Why `path` couldn't be changed. `dirs` are the folders it was written in or going to. */
export const diagnose = async ({ err, path, dirs }: { err: unknown; path: string; dirs: string[] }): Promise<Failure> => {
  const message = err instanceof Error ? err.message : String(err)
  if (err instanceof NeedsFixError) return { reason: 'fix', message }
  if ([path, ...dirs].some(isDriveGone)) return OFFLINE
  const code = codeOf(err)
  // ffmpeg only leaves text, with the reason at the end of a line.
  const isAccess = isAccessCode(code) || /: Permission denied\s*$/m.test(message)
  if (code === 'ENOSPC' || /No space left on device/.test(message)) return FULL
  if (code === 'EBUSY') return BUSY
  if (isAccess) {
    const mode = await stat(path).then((s) => s.mode, () => 0o200)
    if (!(mode & 0o200)) return READ_ONLY
    const opened = await openError(path)
    if (opened === 'EBUSY') return BUSY
    if (isAccessCode(opened)) return DENIED
    for (const dir of dirs) if (existsSync(dir) && !(await canWriteIn(dir))) return DENIED
    return BUSY
  }
  if (await access(path).then(() => false, (e) => codeOf(e) === 'ENOENT')) return GONE
  return { reason: 'other', message }
}
