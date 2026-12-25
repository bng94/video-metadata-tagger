// Grouping the file list by folder, and whether a folder already matches the Jellyfin layout.
// Used by the file list and the folder panel.

import { isSeasonFolder } from '@shared/folderNames'
import { baseName, inLayout, inPlace, parentDir, shouldMoveVideo, withSeparator, type MoveOptions } from '@shared/library'
import type { MediaFile } from '@/types'
import type { Match } from '@/types'
import { moveTarget, type FileEdit, type LookupState } from './edits'

/** Files by the folder they're in, keeping the scan's order. */
export const groupByFolder = (files: MediaFile[]): [string, MediaFile[]][] => {
  const groups = new Map<string, MediaFile[]>()
  for (const f of files) {
    const dir = parentDir(f.path) ?? ''
    groups.set(dir, [...(groups.get(dir) ?? []), f])
  }
  return [...groups]
}

/**
 * Where a folder's matched videos sit, compared with the Jellyfin layout:
 * - 'matches': in the show and season folders the patterns name, nothing to do.
 * - 'readable': Jellyfin can already read it (say "Season 14"), but the pattern names it
 *   differently ("Season 14 - Blue"), so applying with Move renames the folder.
 * - 'partly': most videos are in their show and season folders, but some belong in another
 *   one, say a special (season 0) kept in a season 6 folder.
 * - 'outside': none of them are in a show/season layout.
 */
export type FolderStatus = 'matches' | 'readable' | 'partly' | 'outside'

export interface FolderState {
  status: FolderStatus
  /** How many matched videos aren't in a folder Jellyfin reads as theirs. */
  misplaced: number
}

interface FolderStatusOptions {
  group: MediaFile[]
  lookups: Record<string, LookupState>
  edits: Record<string, FileEdit>
  opts: MoveOptions
}

/** Undefined while nothing in the folder is matched yet. */
export const folderStatus = ({ group, lookups, edits, opts }: FolderStatusOptions): FolderState | undefined => {
  const targets = group.flatMap((f) => {
    const l = lookups[f.path]
    const t = l?.status === 'done' && edits[f.path] ? moveTarget({ edit: edits[f.path], match: l.match, opts }) : undefined
    return t ? [{ path: f.path, t }] : []
  })
  if (!targets.length) return undefined
  if (targets.every(({ path, t }) => inPlace(path, t))) return { status: 'matches', misplaced: 0 }
  const misplaced = targets.filter(({ path, t }) => !inLayout(path, t)).length
  if (!misplaced) return { status: 'readable', misplaced }
  return { status: misplaced === targets.length ? 'outside' : 'partly', misplaced }
}

/** The short note after a folder's name in the file list and detail pane. */
export const folderStatusText = (state: FolderState | undefined): string | undefined => {
  if (!state) return undefined
  if (state.status === 'matches') return 'in place'
  if (state.status === 'readable') return 'Jellyfin folder'
  if (state.status === 'partly') return `${state.misplaced} belong${state.misplaced === 1 ? 's' : ''} in another folder`
  return 'not in a Jellyfin show folder'
}

interface FolderMoveChange {
  path: string
  edit: FileEdit
  match?: Match
  opts: MoveOptions
  /** Move or Don't move, from the folder panel or Settings > Defaults. Missing: as it was. */
  isFolderMoving?: boolean
}

/**
 * Passes the folder's Move choice on to one video. Every folder-wide change goes through here, so a
 * file with its own choice keeps it, and one that's already in place (or has no match) never moves.
 * Left without `isFolderMoving`, it only works out again whether the video is in place.
 */
export const withFolderMove = ({ path, edit, match, opts, isFolderMoving = !!edit.isFolderMoving }: FolderMoveChange): FileEdit => ({
  ...edit,
  isFolderMoving,
  shouldMove: shouldMoveVideo({ path, target: moveTarget({ edit, match, opts }), choice: edit.moveChoice, isFolderMoving }),
})

/** Where a video goes, short enough for one line: "Show (2005)\Season 1" for episodes, the movie's folder otherwise. */
export const placeName = (to: string, isTv: boolean): string => {
  const above = isTv ? parentDir(to) : undefined
  return above ? `${withSeparator(baseName(above))}${baseName(to)}` : baseName(to)
}

/** Whether two paths are the same folder. Letter case is ignored, as on Windows. */
export const isSameFolder = (a: string | undefined, b: string | undefined) => a?.toLowerCase() === b?.toLowerCase()

/**
 * The folder a video is in and the one it moves to, for a table. Inside one show only the season
 * folders differ, so those are enough: "Season 1", "Season 00". Otherwise the show is named too.
 */
export const movePlaces = ({ from, to, isTv }: { from: string; to: string; isTv: boolean }): { from: string; to: string } => {
  if (isSameFolder(parentDir(from), parentDir(to))) return { from: baseName(from), to: baseName(to) }
  return { from: placeName(from, isSeasonFolder(baseName(from))), to: placeName(to, isTv) }
}

/** The same for a folder that moves as a whole: where it is, and where it ends up under its new name. */
export const folderMovePlaces = (dir: string, to: string): { from: string; to: string } => {
  const above = parentDir(dir)
  return { from: above ? baseName(above) : dir, to: isSameFolder(above, parentDir(to)) ? `Stays, renamed "${baseName(to)}"` : placeName(to, true) }
}
