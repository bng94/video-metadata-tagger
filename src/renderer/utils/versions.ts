// Names the versions of a movie ("Akira (1988) [tmdbid-149] - 1080p.mkv"). That needs the files around
// them and the folder they end up in, so it's done for every file at once, from the edits as they are now.

import { useEffect, useMemo, useState } from 'react'
import { baseName, isShowFolder, parentDir, showFolderName, type MoveOptions, type MoveTarget } from '@shared/library'
import { versionNames, type VersionFile } from '@shared/movieNames'
import { splitExt } from '@shared/naming'
import type { Match, MediaFile } from '@/types'
import { finalName, moveTarget, type FileEdit, type LookupState } from './edits'

interface VersionsOptions {
  files: MediaFile[]
  lookups: Record<string, LookupState>
  edits: Record<string, FileEdit>
  opts: MoveOptions
}

interface MovieFile {
  file: MediaFile
  edit: FileEdit
  match: Match & { id: number }
  target: MoveTarget
}

/** The files that share their movie with another one: versions of it, or the parts it's split in. */
const sharedMovies = ({ files, lookups, edits, opts }: VersionsOptions): MovieFile[] => {
  const byMovie = new Map<number, MovieFile[]>()
  for (const file of files) {
    const l = lookups[file.path]
    const edit = edits[file.path]
    if (l?.status !== 'done' || l.match.type !== 'movie' || l.match.id === undefined || !edit) continue
    const target = moveTarget({ edit, match: l.match, opts })
    if (target) byMovie.set(l.match.id, [...(byMovie.get(l.match.id) ?? []), { file, edit, match: { ...l.match, id: l.match.id }, target }])
  }
  return [...byMovie.values()].filter((group) => group.length > 1).flat()
}

/** The name the app gives a file, or the one it keeps when the user typed it or left it as it is. */
const fixedName = (file: MediaFile, edit: FileEdit): string | undefined => {
  if (edit.shouldKeepName) return splitExt(file.name).base
  return edit.style === 'custom' && edit.pattern === undefined ? splitExt(finalName(file, edit)).base : undefined
}

/** The same edits, with every version of a movie named after the folder it's in or moves to. */
export const useVersionNames = (options: VersionsOptions): Record<string, FileEdit> => {
  const { files, lookups, edits, opts } = options
  const movies = useMemo(() => sharedMovies(options), [files, lookups, edits, opts])

  // Which folder a moving file ends up in is for the disk to say: a movie folder that's already there is used as it is.
  const moving = movies.filter(({ edit }) => edit.shouldMove).map(({ file, target }) => ({ path: file.path, move: target }))
  const movingKey = JSON.stringify(moving)
  const [folders, setFolders] = useState<{ key: string; names: Record<string, string> }>()
  useEffect(() => {
    if (!moving.length) return
    let isLive = true
    const dirs = [...new Set(moving.map((i) => parentDir(i.path) ?? ''))]
    void Promise.all(dirs.map((dir) => window.api.folderMovePreview({ dir, items: moving.filter((i) => (parentDir(i.path) ?? '') === dir) }).catch(() => undefined))).then((plans) => {
      const places = plans.flatMap((plan) => plan?.groups ?? []).flatMap(({ to, paths }) => paths.map((path) => [path, baseName(to)] as const))
      if (isLive) setFolders({ key: movingKey, names: Object.fromEntries(places) })
    })
    return () => {
      isLive = false
    }
  }, [movingKey])

  return useMemo(() => {
    if (!movies.length) return edits
    const folderOf = ({ file, edit, target }: MovieFile): string | undefined => {
      const planned = showFolderName(target)
      if (edit.shouldMove) return (folders?.key === movingKey ? folders.names[file.path] : undefined) ?? planned
      const own = baseName(parentDir(file.path) ?? '')
      return isShowFolder({ folder: own, base: target.base, tmdbId: target.tmdbId, named: planned }) ? own : undefined
    }
    const names = versionNames(
      movies.map((movie): VersionFile => {
        const { file, edit, match } = movie
        return { path: file.path, id: match.id, folder: folderOf(movie), naming: match.naming!, style: edit.style === 'custom' ? 'basic' : edit.style, pattern: edit.pattern, fixed: fixedName(file, edit) }
      }),
    )
    const changed = movies.flatMap(({ file, edit }) => {
      const rename = names.get(file.path)
      if (rename === undefined || rename === edit.rename) return []
      return [[file.path, { ...edit, rename, shouldRename: finalName(file, { ...edit, rename }) !== file.name }] as const]
    })
    return changed.length ? { ...edits, ...Object.fromEntries(changed) } : edits
  }, [movies, edits, folders, movingKey])
}
