// Reads the whole series from disk, so Review can point out names that clash or are shared, also in
// seasons that weren't opened. Only lists folders: nothing is opened or changed.

import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { VIDEO_EXTENSIONS } from '@shared/fields'
import { folderSkipper } from '@shared/leftAlone'
import { isInFolder, isLibraryFolder, plainNameFolderAbove, showFolderAbove } from '@shared/library'
import { findNameProblems, type PlannedVideo } from '@shared/nameCheck'
import type { ApplyItem, NameCheck, NameCheckItem } from '@/types'
import { pathAfterFolderMove, planFolderMove, withMove } from '@main/files/folderMove'
import { moveDir } from '@main/files/writer'

const MAX_DEPTH = 6

const listVideos = async ({ dir, isRecursive, unread, depth = 0 }: { dir: string; isRecursive: boolean; unread: string[]; depth?: number }): Promise<string[]> => {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    unread.push(dir)
    return []
  }
  const visible = entries.filter((e) => !e.name.startsWith('.'))
  const videos = visible.filter((e) => !e.isDirectory() && VIDEO_EXTENSIONS.includes(extname(e.name).toLowerCase())).map((e) => join(dir, e.name))
  if (!isRecursive || depth >= MAX_DEPTH) return videos
  const isLeftOut = folderSkipper(dir, entries.map((e) => e.name))
  const subs = visible.filter((e) => e.isDirectory() && !isLeftOut(e.name))
  const below = await Promise.all(subs.map((e) => listVideos({ dir: join(dir, e.name), isRecursive, unread, depth: depth + 1 })))
  return [...videos, ...below.flat()]
}

/** Where applying would put each video, in the order it does them: whole folders first, then file by file. */
const planPaths = async (items: ApplyItem[]): Promise<PlannedVideo[]> => {
  const byDir = new Map<string, ApplyItem[]>()
  for (const i of items) if (i.move) byDir.set(dirname(i.path), [...(byDir.get(dirname(i.path)) ?? []), i])
  const movedDirs = new Map<string, string>()
  for (const [dir, group] of byDir) {
    const plan = await planFolderMove({ dir, items: withMove(group) })
    if (plan.isWholeFolder && plan.to) movedDirs.set(dir, plan.to)
  }
  return Promise.all(
    items.map(async (item) => {
      const dir = dirname(item.path)
      const movedTo = item.move && movedDirs.get(dir)
      const start = movedTo ? pathAfterFolderMove(item.path, dir, movedTo) : item.path
      // A video that can't be placed fails with its own message when applying, and stays where it is.
      const toDir = item.move && !movedTo ? await moveDir(item.path, item.move).catch(() => dir) : dirname(start)
      return { path: item.path, start, to: join(toDir, item.newName?.trim() || basename(item.path)) }
    }),
  )
}

/** The folders that hold a video's series: the show folder it's in, and the one in the library it belongs to. */
const seriesFolders = async ({ item, target }: NameCheckItem): Promise<string[]> => {
  const dirs: string[] = []
  const above = showFolderAbove(item.path, target) ?? (target?.kind === 'tv' ? plainNameFolderAbove(item.path, target) : undefined)
  if (above) dirs.push(above)
  if (target) {
    const dest = await moveDir(item.path, target).catch(() => undefined)
    if (dest) dirs.push(target.kind === 'tv' ? dirname(dest) : dest)
  }
  return dirs.filter((d) => existsSync(d))
}

export const checkNames = async (items: NameCheckItem[]): Promise<NameCheck> => {
  const planned = await planPaths(items.map((i) => i.item))
  const series = new Map<string, string>()
  // Videos next to each other share their series folders, so one per folder and show is enough.
  const seen = new Set<string>()
  for (const i of items) {
    const id = JSON.stringify([dirname(i.item.path), i.target?.base, i.target?.root])
    if (seen.has(id)) continue
    seen.add(id)
    for (const dir of await seriesFolders(i)) series.set(dir.toLowerCase(), dir)
  }
  // Folders inside another one on the list are covered by it. A whole library or drive is never read as one series.
  const whole = [...series.values()].filter((d) => dirname(d) !== d && !isLibraryFolder(basename(d)))
  const roots = whole.filter((d) => !whole.some((other) => other !== d && isInFolder(d, other)))
  const nearby = new Map([...planned.map((p) => dirname(p.path)), ...planned.map((p) => dirname(p.to))].map((d) => [d.toLowerCase(), d]))
  const alone = [...nearby.values()].filter((d) => !roots.some((r) => isInFolder(d, r)) && existsSync(d))

  const unread: string[] = []
  const lists = await Promise.all([
    ...roots.map((dir) => listVideos({ dir, isRecursive: true, unread })),
    ...alone.map((dir) => listVideos({ dir, isRecursive: false, unread })),
  ])
  return { ...findNameProblems({ videos: [...new Set(lists.flat())], planned, series: roots }), unread }
}
