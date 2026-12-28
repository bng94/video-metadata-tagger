// Moves a whole folder into the Jellyfin layout in one step, instead of video by video:
//
//   TV Shows\Power Rangers Ninja Storm\            -> TV Shows\Power Rangers (1993) [tmdbid-2328]\Season 11 - Ninja Storm\
//   ...\Power Rangers (1993) [tmdbid-2328]\Season 11 - Storm\ -> ...\Season 11 - Ninja Storm\ (a rename in place)
//
// Everything in the folder goes with it: subtitles, .nfo files, artwork, anything else the user keeps there.
// When the folder can't move as one (the season folder is already there, other videos in it aren't
// moving, it holds more than one season...), the videos move one by one as before and the plan says why.

import { existsSync } from 'node:fs'
import { mkdir, readdir, rename } from 'node:fs/promises'
import { basename, dirname, extname, join, relative } from 'node:path'
import { VIDEO_EXTENSIONS } from '@shared/fields'
import { isSeasonFolder } from '@shared/folderNames'
import { folderSkipper, isExtraVideo } from '@shared/leftAlone'
import type { MoveTarget } from '@shared/library'
import type { FolderMoveGroup, FolderMovePlan, FolderMoveRequest } from '@/types'
import { logChange, moveDir, samePath } from '@main/files/writer'

/** A video that would be listed. Trailers and other extras aren't: they go along with their folder. */
const isVideo = (name: string) => VIDEO_EXTENSIONS.includes(extname(name).toLowerCase()) && !isExtraVideo(name)

/** Whether `child` is somewhere inside `dir`. */
const isInside = (child: string, dir: string) => {
  const lower = (p: string) => (process.platform === 'linux' ? p : p.toLowerCase()).replace(/[\\/]+$/, '')
  return lower(child).startsWith(lower(dir) + (dir.includes('\\') ? '\\' : '/'))
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The first folder at or below `dir` with a video in it, however deep. Throws when one can't be read. */
const folderWithVideo = async (dir: string): Promise<string | undefined> => {
  const entries = await readdir(dir, { withFileTypes: true })
  if (entries.some((e) => !e.isDirectory() && isVideo(e.name))) return dir
  const isLeftOut = folderSkipper(dir, entries.map((e) => e.name))
  for (const e of entries.filter((x) => x.isDirectory() && !isLeftOut(x.name))) {
    const found = await folderWithVideo(join(dir, e.name))
    if (found) return found
  }
  return undefined
}

/** Reasons a folder with videos inside its subfolders can't move as one. Undefined when it can. */
const subfolderProblem = async (dir: string, names: { name: string; isDir: boolean }[]): Promise<string | undefined> => {
  // Theme videos, trailers and other extras aren't episodes, so they go along with the folder.
  const isLeftOut = folderSkipper(dir, names.map((n) => n.name))
  for (const { name } of names.filter((n) => n.isDir && !isLeftOut(n.name))) {
    if (isSeasonFolder(name)) return `It has a season folder inside ("${name}"), so only its own videos move.`
    try {
      const found = await folderWithVideo(join(dir, name))
      if (found) return `Its subfolder "${relative(dir, found)}" has videos too, so only this folder's videos move.`
    } catch {
      return `Its subfolder "${name}" can't be read, so only this folder's videos move.`
    }
  }
  return undefined
}

/**
 * Where a folder's videos go and whether the folder itself can move there.
 * `items` are the folder's videos that are set to move, each with its own target.
 */
export const planFolderMove = async ({ dir, items }: FolderMoveRequest): Promise<FolderMovePlan> => {
  if (!items.length) return { isWholeFolder: false }
  let dests: string[]
  try {
    dests = await Promise.all(items.map((i) => moveDir(i.path, i.move)))
  } catch (err) {
    return { isWholeFolder: false, error: err instanceof Error ? err.message : String(err) }
  }
  const to = dests[0]
  const showDir = items[0].move.kind === 'tv' ? dirname(to) : to
  const isNewShowFolder = !existsSync(showDir)
  const groups: FolderMoveGroup[] = []
  dests.forEach((d, i) => {
    const group = groups.find((g) => samePath(g.to, d)) ?? groups[groups.push({ to: d, paths: [], count: 0, inPlace: 0 }) - 1]
    group.count++
    group.paths.push(items[i].path)
    if (samePath(dirname(items[i].path), d)) group.inPlace++
  })
  const plan = (reason?: string): FolderMovePlan => ({ to, isWholeFolder: !reason, reason, isNewShowFolder, showDir, groups })

  // Several season folders: the Move box lists each, so no reason is needed.
  if (groups.length > 1) return { isWholeFolder: false, isNewShowFolder, showDir, groups }
  if (to === dir) return { to, isWholeFolder: false, isNewShowFolder: false, showDir, groups }
  if (dirname(dir) === dir) return plan('It is the top of a drive, so its videos move one by one.')
  if (isInside(to, dir)) return plan(`The new folder would be inside this one, so its videos move into it one by one.`)
  if (isInside(dir, to)) return plan('This folder is inside where its videos go, so they move one by one.')
  if (existsSync(to) && !samePath(to, dir)) return plan(`"${basename(to)}" is already there, so the videos move into it one by one.`)

  let entries: { name: string; isDir: boolean }[]
  try {
    entries = (await readdir(dir, { withFileTypes: true })).map((d) => ({ name: d.name, isDir: d.isDirectory() }))
  } catch {
    return plan("This folder can't be read, so its videos move one by one.")
  }
  const moving = new Set(items.map((i) => basename(i.path).toLowerCase()))
  const staying = entries.filter((e) => !e.isDir && isVideo(e.name) && !moving.has(e.name.toLowerCase())).length
  if (staying) return plan(`${plural(staying, 'other video')} in this folder ${staying === 1 ? "isn't" : "aren't"} set to move (unchecked, set to stay, unmatched or locked), so only the ones set to move do.`)
  const problem = await subfolderProblem(dir, entries)
  return plan(problem)
}

/** Moves (or renames) the folder as planned. Returns an error message instead of throwing; the caller then moves videos one by one. */
export const moveFolder = async ({ from, to }: { from: string; to: string }): Promise<string | undefined> => {
  try {
    await mkdir(dirname(to), { recursive: true })
    if (samePath(from, to)) {
      // Only the letter case changes: Windows needs a step through another name.
      const tmp = `${from}.vmt-tmp`
      await rename(from, tmp)
      try {
        await rename(tmp, to)
      } catch (err) {
        // Never leave the folder under the in-between name.
        await rename(tmp, from)
        throw err
      }
    } else {
      await rename(from, to)
    }
    logChange({ folder: { from, to } })
    return undefined
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  }
}

/** The video's place once its folder has moved. */
export const pathAfterFolderMove = (path: string, from: string, to: string) => join(to, path.slice(from.length).replace(/^[\\/]+/, ''))

/** Narrows apply items to the ones with a move, for planning. */
export const withMove = <T extends { path: string; move?: MoveTarget }>(items: T[]) =>
  items.filter((i): i is T & { move: MoveTarget } => !!i.move)
