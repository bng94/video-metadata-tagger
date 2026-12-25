// Finds names that get in each other's way, before anything is written: two files that would get the
// same name, and videos that only differ in their extension. Works on paths as text; the main process
// reads the folders. Letter case is ignored, as on Windows.

import type { SharedName } from '@/types'
import { baseName, isInFolder, parentDir } from './library.ts'

export interface PlannedVideo {
  /** Where the video is now. */
  path: string
  /** Where it is once folders that move as a whole have moved. The same as `path` for most. */
  start: string
  /** Where applying puts it. */
  to: string
}

const key = (path: string) => path.toLowerCase()
const stem = (path: string) => baseName(path).replace(/\.[^.]+$/, '').toLowerCase()
const folderOf = (path: string) => key(parentDir(path) ?? '')
/** A name that says which episode it is by itself. "Episode 01" doesn't: every season has one. */
const hasEpisodeCode = (path: string) => /(?<![a-z0-9])s\d{1,2}\s?-?\s?e\d{1,4}(?!\d)|\b\d{1,2}x\d{1,3}\b/i.test(stem(path))

const groupBy = <T>(list: T[], keyOf: (item: T) => string): T[][] => {
  const groups = new Map<string, T[]>()
  for (const item of list) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item])
  return [...groups.values()]
}

/**
 * Plays the changes through in order, the way applying does them. `videos` is every video in the
 * folders involved. Returns the ones whose name is taken when their turn comes, and where each video ends up.
 */
const playThrough = (videos: string[], planned: PlannedVideo[]) => {
  /** Who is at each place, by the path it has now. */
  const at = new Map(videos.map((v) => [key(v), v]))
  const end = new Map(videos.map((v) => [v, v]))
  for (const p of planned) {
    at.delete(key(p.path))
    // The scan's spelling of the path wins over the one listed from disk.
    for (const v of end.keys()) if (key(v) === key(p.path)) end.delete(v)
  }
  for (const p of planned) {
    at.set(key(p.start), p.path)
    end.set(p.path, p.start)
  }
  const taken: Record<string, string> = {}
  for (const p of planned) {
    const holder = at.get(key(p.to))
    if (holder !== undefined && holder !== p.path) {
      taken[p.path] = holder
      continue
    }
    at.delete(key(p.start))
    at.set(key(p.to), p.path)
    end.set(p.path, p.to)
  }
  return { taken, end }
}

interface NameProblemsOptions {
  /** Every video in the folders involved, planned or not. */
  videos: string[]
  /** The videos that change, in the order applying does them. */
  planned: PlannedVideo[]
  /** The series folders. The same episode name only counts twice within one of them. */
  series: string[]
}

export const findNameProblems = ({ videos, planned, series }: NameProblemsOptions): { taken: Record<string, string>; shared: SharedName[] } => {
  const { taken, end } = playThrough(videos, planned)
  const all = [...end].map(([now, after]) => ({ now, after }))
  const shared: SharedName[] = []

  const sameFolder = groupBy(all, (v) => `${folderOf(v.after)}|${stem(v.after)}`)
  for (const group of sameFolder) if (group.length > 1) shared.push({ kind: 'folder', paths: group.map((v) => v.now) })

  // Together now, apart afterwards: the subtitles they share can only go with one of them.
  const isTogether = (a: { after: string }, b: { after: string }) => folderOf(a.after) === folderOf(b.after) && stem(a.after) === stem(b.after)
  const order = new Map(planned.map((p, i) => [p.path, i]))
  for (const group of groupBy(all, (v) => `${folderOf(v.now)}|${stem(v.now)}`)) {
    if (group.length < 2 || group.every((v) => isTogether(v, group[0]))) continue
    const leaving = group.filter((v) => stem(v.after) !== stem(v.now) || folderOf(v.after) !== folderOf(v.now))
    const taker = leaving.sort((a, b) => (order.get(a.now) ?? 0) - (order.get(b.now) ?? 0))[0]
    shared.push({ kind: 'parting', paths: group.map((v) => v.now), taker: taker?.now })
  }

  // The same episode in two folders of the series, say a second copy left in another season's folder.
  const seriesOf = (v: { now: string; after: string }) => series.find((dir) => isInFolder(v.after, dir)) ?? series.find((dir) => isInFolder(v.now, dir))
  const coded = all.filter((v) => hasEpisodeCode(v.after) && seriesOf(v))
  for (const group of groupBy(coded, (v) => `${seriesOf(v)}|${stem(v.after)}`)) {
    if (new Set(group.map((v) => folderOf(v.after))).size > 1) shared.push({ kind: 'elsewhere', paths: group.map((v) => v.now) })
  }
  return { taken, shared }
}
