// Applies the confirmed changes to a file: writes metadata, then renames it.
//
// Metadata is written by remuxing (copying the streams without re-encoding) into
// a temporary file next to the original. The temporary file is checked before it
// replaces the original, so a failed write never damages the source video.

import { appendFileSync, existsSync, statfsSync } from 'node:fs'
import { access, constants, copyFile, mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { companionName } from '@shared/companions'
import { containerFor, LIST_FIELDS, supports, VIDEO_EXTENSIONS, type FieldId } from '@shared/fields'
import { destinationDir, isShowFolder, libraryRootOf, parentDir, plainNameFolderAbove, sameSeasonFolder, showFolderAbove, showFolderName, type MoveTarget } from '@shared/library'
import { planNfo, type NfoData, type NfoPlan } from '@shared/nfo'
import type { ApplyItem, ApplyResult, ApplyStep, Extras, NfoPreview, NfoPreviewRequest } from '@/types'
import { CancelledError, FFMPEG, run } from '@main/files/binaries'
import { diagnose, NeedsFixError, type Failure } from '@main/files/failure'
import { probe } from '@main/files/media'
import { writeXtra } from '@main/files/mp4xtra'
import { READ_KEYS, WRITE_KEYS, XTRA_KEYS } from '@main/files/tagmap'
import { dataPath } from '@main/config'

const INVALID_NAME = /[<>:"/\\|?*\u0000-\u001f]/

const splitList = (value: string): string[] => {
  return value.split(';').map((v) => v.trim()).filter(Boolean)
}

interface FfmpegOptions {
  src: string
  tmp: string
  item: ApplyItem
  /** The file's tags before the change, for the number that isn't changing. */
  tags: Record<string, string>
  shouldMapAll: boolean
}

const ffmpegArgs = ({ src, tmp, item, tags, shouldMapAll }: FfmpegOptions): string[] => {
  const container = containerFor(extname(src))
  const meta: string[] = []
  for (const [field, value] of Object.entries(item.fields) as [FieldId, string][]) {
    if (!supports(container, field)) continue
    const text = LIST_FIELDS.includes(field) ? splitList(value).join('; ') : value.trim()
    // Emptying a field empties every tag it's read from, or an older one would still show.
    const keys = text ? WRITE_KEYS[container][field] : [...new Set([...(WRITE_KEYS[container][field] ?? []), ...(READ_KEYS[container][field] ?? [])])]
    for (const key of keys ?? []) meta.push('-metadata', `${key}=${text}`)
  }
  if (container === 'mp4' && item.kind) {
    // iTunes/Apple TV media kind: 9 = movie, 10 = TV show.
    meta.push('-metadata', `media_type=${item.kind === 'tv' ? 10 : 9}`)
    // Only changed fields are sent, so the other number comes from the file.
    const s = (item.fields.season ?? tags.season_number ?? '').trim()
    const e = (item.fields.episode ?? tags.episode_sort ?? '').trim()
    if (item.kind === 'tv' && (item.fields.season !== undefined || item.fields.episode !== undefined)) {
      meta.push('-metadata', `episode_id=${s && e ? `S${s.padStart(2, '0')}E${e.padStart(2, '0')}` : ''}`)
    }
  }
  const map = shouldMapAll ? ['-map', '0'] : ['-map', '0:v?', '-map', '0:a?', '-map', '0:s?']
  return ['-hide_banner', '-v', 'error', '-y', '-i', src, ...map, '-map_metadata', '0', '-map_chapters', '0', '-c', 'copy', ...meta, tmp]
}

/**
 * Deletes the temporary copy. After Stop, Windows can hold on to it for a moment, so it's tried again for a while.
 * It never throws: that would hide why the write ended.
 */
const removeTemp = async (tmp: string): Promise<void> => {
  // Node only retries with `recursive`, which does the same thing for a single file.
  await rm(tmp, { force: true, recursive: true, maxRetries: 10, retryDelay: 100 }).catch(() => undefined)
}

const writeTags = async (src: string, item: ApplyItem, signal?: AbortSignal): Promise<void> => {
  const container = containerFor(extname(src))
  const fields = Object.keys(item.fields).filter((f) => supports(container, f as FieldId))
  if (!fields.length) return

  const size = (await stat(src)).size
  const free = statfsSync(dirname(src))
  if (free.bavail * free.bsize < size * 1.05) {
    throw new Error("There isn't enough free space on the drive to safely rewrite this file. Free some up, then try again.")
  }

  const before = await probe(src)
  const tags = before.format?.tags ?? {}
  const tmp = join(dirname(src), `.${basename(src, extname(src))}.vmt-tmp${extname(src)}`)
  try {
    try {
      await run(FFMPEG, ffmpegArgs({ src, tmp, item, tags, shouldMapAll: true }), signal)
    } catch (err) {
      if (err instanceof CancelledError) throw err
      // Some files carry data streams the target format can't hold; retry with just video, audio and subtitles.
      await run(FFMPEG, ffmpegArgs({ src, tmp, item, tags, shouldMapAll: false }), signal)
    }

    if (container === 'mp4') {
      // ffmpeg drops the Xtra box, so what the original has in it (star ratings included) is carried over.
      const xtra: Record<string, string[]> = {}
      for (const [field, key] of Object.entries(XTRA_KEYS) as [FieldId, string][]) {
        const value = item.fields[field]
        if (value !== undefined) xtra[key] = LIST_FIELDS.includes(field) ? splitList(value) : [value.trim()]
      }
      if (!writeXtra({ file: tmp, values: xtra, carryFrom: src })) {
        throw new Error("Couldn't add the Windows fields (Directors, Writers...) to this MP4.")
      }
    }

    const after = await probe(tmp)
    const durA = Number(before.format?.duration ?? 0)
    const durB = Number(after.format?.duration ?? 0)
    const streamsA = before.streams?.filter((s) => s.codec_type === 'video' || s.codec_type === 'audio').length ?? 0
    const streamsB = after.streams?.filter((s) => s.codec_type === 'video' || s.codec_type === 'audio').length ?? 0
    if (Math.abs(durA - durB) > 1 || streamsA !== streamsB) {
      throw new Error('The rewritten file didn\'t match the original, so it was discarded. The original is unchanged.')
    }

    // Last chance to stop: past here the new copy replaces the original.
    if (signal?.aborted) throw new CancelledError()
    const st = await stat(src)
    await utimes(tmp, st.atime, st.mtime)
    await rename(tmp, src)
  } finally {
    await removeTemp(tmp)
  }
}

/**
 * Renames and moves the files that belong to the video (see companionName) so they aren't orphaned.
 * A companion is skipped if a file with its new name is already where it would go.
 */
const moveCompanions = async ({ dir, oldName, toDir, newName }: { dir: string; oldName: string; toDir: string; newName: string }): Promise<void> => {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return
  }
  const otherVideos = names.filter((n) => VIDEO_EXTENSIONS.includes(extname(n).toLowerCase()))
  for (const name of names) {
    const target = companionName({ name, oldName, newName, otherVideos })
    if (!target || (target === name && samePath(dir, toDir)) || existsSync(join(toDir, target))) continue
    try {
      await rename(join(dir, name), join(toDir, target))
    } catch {
      // A companion that can't be renamed doesn't fail the video's rename.
    }
  }
}

/** A file's text, or undefined if it isn't there. */
const readIfExists = async (path: string): Promise<string | undefined> => {
  return existsSync(path) ? readFile(path, 'utf8') : undefined
}

const nfoNameFor = (videoName: string) => basename(videoName, extname(videoName)) + '.nfo'

/**
 * What applying would write, for the preview. When the video is being renamed, the
 * .nfo it has now moves with it, unless one with the new name is already there.
 */
export const previewNfo = async ({ path: videoPath, newName, data }: NfoPreviewRequest): Promise<NfoPreview> => {
  const dir = dirname(videoPath)
  const name = nfoNameFor(newName?.trim() || basename(videoPath))
  const oldName = nfoNameFor(basename(videoPath))
  let currentName = name
  let current = await readIfExists(join(dir, name))
  if (current === undefined) {
    currentName = oldName
    current = await readIfExists(join(dir, oldName))
  }
  const plan: NfoPlan = data ? planNfo(current, data) : { status: 'skip' }
  return { ...plan, name, current, currentName: current === undefined ? undefined : currentName }
}

/**
 * Creates "<video name>.nfo", or updates the one already there. Returns a warning
 * instead of throwing, because the video itself has already been updated. Without a
 * reason in it, the .nfo was left alone on purpose.
 */
const writeNfo = async (videoPath: string, data: NfoData): Promise<{ message: string; reason?: Failure['reason'] } | undefined> => {
  const nfoPath = join(dirname(videoPath), nfoNameFor(basename(videoPath)))
  try {
    const current = await readIfExists(nfoPath)
    const plan = planNfo(current, data)
    if (!plan.xml) return { message: `${basename(nfoPath)} already exists but isn't a Kodi/Jellyfin .nfo, so it was left unchanged.` }
    if (plan.xml === current) return undefined // already says all this
    // Write next to it first, so a failed write never leaves half a file.
    const tmp = nfoPath + '.vmt-tmp'
    await writeFile(tmp, plan.xml, 'utf8')
    await rename(tmp, nfoPath)
    // Read it back: a network drive can report a write that didn't land.
    if ((await readIfExists(nfoPath)) !== plan.xml) return { message: `${basename(nfoPath)} was written, but reading it back gave something else.`, reason: 'other' }
    return undefined
  } catch (err) {
    await rm(nfoPath + '.vmt-tmp', { force: true }).catch(() => undefined)
    const { reason, message } = await diagnose({ err, path: nfoPath, dirs: [dirname(nfoPath)] })
    return { message: `The .nfo couldn't be written. ${message}`, reason }
  }
}

/** Windows and macOS paths ignore case. */
export const samePath = (a: string, b: string) => (process.platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase())

const subfoldersOf = async (dir: string): Promise<string[]> => (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)

/**
 * The library folder for a video. Its show may sit in a folder without the year ("Sherlock"), and then
 * the library is above that, or a video in "Sherlock\Bonus" would get a second show folder in there.
 * When that folder holds the show's real folder ("Doctor Who\Doctor Who (2005)"), it's the library itself.
 */
const libraryFor = async (videoPath: string, move: MoveTarget): Promise<string | undefined> => {
  const plain = move.kind === 'tv' && !showFolderAbove(videoPath, move) ? plainNameFolderAbove(videoPath, move) : undefined
  const above = plain && parentDir(plain)
  if (!plain || !above) return libraryRootOf(videoPath, move)
  const named = showFolderName(move)
  const inside = await subfoldersOf(plain).catch(() => [])
  return inside.some((folder) => isShowFolder({ folder, base: move.base, tmdbId: move.tmdbId, named })) ? plain : above
}

/** destinationDir, whose errors all say something is still to be picked in the app. */
const placeFor: typeof destinationDir = (request) => {
  try {
    return destinationDir(request)
  } catch (err) {
    throw new NeedsFixError(err instanceof Error ? err.message : String(err))
  }
}

/** The Jellyfin folder this video goes in, reusing a show folder that's already in the library folder. */
export const moveDir = async (videoPath: string, move: MoveTarget): Promise<string> => {
  const root = move.root || (await libraryFor(videoPath, move))
  if (!root) return placeFor({ target: move, videoPath, existing: [] }) // throws the "pick the library folder" message
  let existing: string[]
  try {
    existing = await subfoldersOf(root)
  } catch {
    throw new Error(`The library folder ${root} can't be opened. Check that it's there, then try again.`)
  }
  const dest = placeFor({ target: { ...move, root }, videoPath, existing })
  if (move.kind !== 'tv' || existsSync(dest)) return dest
  // The season is already there under another spelling: use that folder rather than a second one.
  try {
    const showDir = dirname(dest)
    const names = await subfoldersOf(showDir)
    const same = sameSeasonFolder(names, move)
    // A video already in that folder keeps the planned name, so the folder itself gets renamed.
    return same && !samePath(join(showDir, same), dirname(videoPath)) ? join(showDir, same) : dest
  } catch {
    return dest
  }
}

/**
 * Copies theme music and backdrop videos into the show folder the video is in, however deep
 * (or, when none of the folders is the show's, next to the video). Copies, so the picked files stay where they are. Files already there are kept.
 */
export const addExtras = async (videoPath: string, extras: Extras, target?: MoveTarget): Promise<string | undefined> => {
  const showDir = showFolderAbove(videoPath, target) ?? dirname(videoPath)
  const skipped: string[] = []
  const copy = async (from: string, to: string) => {
    try {
      await mkdir(dirname(to), { recursive: true })
      await copyFile(from, to, constants.COPYFILE_EXCL)
    } catch (err) {
      skipped.push(`${basename(from)} (${(err as NodeJS.ErrnoException).code === 'EEXIST' ? 'already there' : err instanceof Error ? err.message : String(err)})`)
    }
  }
  if (extras.theme) await copy(extras.theme, join(showDir, 'theme' + extname(extras.theme).toLowerCase()))
  for (const b of extras.backdrops ?? []) await copy(b, join(showDir, 'backdrops', basename(b)))
  logChange({ extras: { to: showDir, ...extras } })
  return skipped.length ? `Not copied into ${showDir}: ${skipped.join(', ')}.` : undefined
}

export const logChange = (entry: object): void => {
  try {
    appendFileSync(dataPath('history'), JSON.stringify({ time: new Date().toISOString(), ...entry }) + '\n')
  } catch {
    // Logging is best effort.
  }
}

/**
 * Applies one video's changes. Stopping (`signal`) interrupts the slow tag rewrite, which leaves the
 * file untouched. Once the new tags are in, the rename and .nfo (which take a moment) still finish,
 * so a video is never left half done. `onStep` hears about each part as it finishes.
 */
export const applyItem = async (item: ApplyItem, signal?: AbortSignal, onStep?: (step: ApplyStep, isOk: boolean) => void): Promise<ApplyResult> => {
  let path = item.path
  let toDir = dirname(path)
  const done: ApplyStep[] = []
  const finish = (step: ApplyStep, isOk = true) => {
    if (isOk) done.push(step)
    onStep?.(step, isOk)
  }
  try {
    if (signal?.aborted) throw new CancelledError()
    await access(path)

    // Everything that could stop the rename or move is checked first, so a file that can't get its
    // new name keeps its old details too.
    const newName = item.newName?.trim() || basename(path)
    if (item.move) toDir = await moveDir(path, item.move)
    const target = join(toDir, newName)
    const isMoving = !samePath(toDir, dirname(path))
    const assertFree = () => {
      if (samePath(target, path) || !existsSync(target)) return
      throw new NeedsFixError(isMoving ? `${target} already exists. Give this file another name.` : `Another file in this folder is already named "${newName}". Give this one another name.`)
    }
    if (target !== path && (INVALID_NAME.test(newName) || /[. ]$/.test(newName))) {
      throw new NeedsFixError('The new name has characters that filenames can\'t contain.')
    }
    assertFree()

    await writeTags(path, item, signal)
    if (Object.keys(item.fields).length) finish('details')

    if (target !== path) {
      // Checked again: writing the tags can take minutes on a network drive.
      assertFree()
      if (isMoving) await mkdir(toDir, { recursive: true })
      try {
        await rename(path, target)
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'EXDEV') throw new NeedsFixError("The library folder is on a different drive. The app only moves files within one drive, so nothing was copied.")
        throw err
      }
      await moveCompanions({ dir: dirname(path), oldName: basename(path), toDir, newName })
      path = target
    }
    if (item.newName) finish('rename')
    if (item.move) finish('move')
    const warning = item.nfo ? await writeNfo(path, item.nfo) : undefined
    if (item.nfo) finish('nfo', !warning)
    logChange({ from: item.path, to: path, fields: item.fields, nfo: !item.nfo ? 'not asked for' : warning ? 'failed' : 'written', warning: warning?.message })
    return { path: item.path, isOk: true, newPath: path, warning: warning?.message, reason: warning?.reason, done }
  } catch (err) {
    if (err instanceof CancelledError) return { path: item.path, isOk: false, isCancelled: true, error: err.message, done }
    const { reason, message } = await diagnose({ err, path, dirs: [...new Set([dirname(path), toDir])] })
    // Kept in the log, because the message leaves the details out.
    logChange({ failed: item.path, done, reason, error: err instanceof Error ? err.message : String(err) })
    return {
      path: item.path,
      isOk: false,
      newPath: path !== item.path ? path : undefined,
      error: message,
      reason,
      done,
    }
  }
}
