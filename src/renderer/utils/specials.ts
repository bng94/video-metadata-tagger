// Works out where specials go when they're left with their season. It needs the files around them, so
// it's done for every file at once, from the edits as they are now.

import { inLayout, parentDir, type MoveOptions } from '@shared/library'
import { specialHome } from '@shared/specials'
import type { Match, MediaFile } from '@/types'
import { moveTarget, ownMoveTarget, seasonOf, type FileEdit, type LookupState } from './edits'
import { groupByFolder, withFolderMove } from './folders'

export const isSpecialEpisode = (edit: FileEdit, match?: Match): boolean => match?.type === 'tv' && seasonOf(edit, match) === '0'

/** A special kept outside its show's Season 00 folder. */
export const isStraySpecial = ({ path, edit, match, opts }: { path: string; edit: FileEdit; match?: Match; opts: MoveOptions }): boolean => {
  if (!isSpecialEpisode(edit, match)) return false
  const target = ownMoveTarget({ edit, match, opts })
  return !!target && !inLayout(path, target)
}

interface PlaceSpecialsOptions {
  files: MediaFile[]
  lookups: Record<string, LookupState>
  edits: Record<string, FileEdit>
  opts: MoveOptions
}

/** The same edits, with a home season on every special that's left with its season. */
export const placeSpecials = ({ files, lookups, edits, opts }: PlaceSpecialsOptions): Record<string, FileEdit> => {
  const matchOf = (path: string) => {
    const l = lookups[path]
    return l?.status === 'done' ? l.match : undefined
  }
  const changed: Record<string, FileEdit> = {}
  for (const [dir, group] of groupByFolder(files)) {
    for (const { path } of group) {
      const edit = edits[path]
      const match = matchOf(path)
      if (!edit || (!edit.isSpecialLeft && edit.specialHome === undefined)) continue
      const isLeft = !!edit.isSpecialLeft && isSpecialEpisode(edit, match)
      const episodes = !isLeft
        ? []
        : group.flatMap((f) => {
            const m = matchOf(f.path)
            const e = edits[f.path]
            const t = e && m?.type === 'tv' && m.id === match?.id && !isSpecialEpisode(e, m) ? moveTarget({ edit: e, match: m, opts }) : undefined
            return t ? [t] : []
          })
      const home = isLeft ? specialHome({ dir: dir || (parentDir(path) ?? ''), episodes }) : undefined
      if (JSON.stringify(home) === JSON.stringify(edit.specialHome)) continue
      changed[path] = withFolderMove({ path, edit: { ...edit, specialHome: home }, match, opts })
    }
  }
  return Object.keys(changed).length ? { ...edits, ...changed } : edits
}
