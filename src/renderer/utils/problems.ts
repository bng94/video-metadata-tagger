// What's off about a file: said in a line under its name in the file list, in full in its own panel,
// and grouped by cause in its folder's panel. Worked out from the edits, so a fix anywhere shows everywhere.

import { baseName, inLayout, parentDir, seasonFolderName, type MoveOptions } from '@shared/library'
import type { Problem } from '@shared/problems'
import type { MediaFile } from '@/types'
import { episodeCode, episodeOf, hasChanges, hasOpenSpotConflict, idsApply, moveTarget, seasonOf, type FileEdit, type LookupState } from './edits'
import { folderStatus, groupByFolder } from './folders'

interface ProblemOptions {
  files: MediaFile[]
  lookups: Record<string, LookupState>
  edits: Record<string, FileEdit>
  locked: Set<string>
  opts: MoveOptions
}

/** The file's own problem with its match, if it has one. */
const matchProblem = (lookup: LookupState, edit: FileEdit | undefined): Problem | undefined => {
  if (lookup.status === 'error') return { kind: 'error', label: 'Error', text: 'Lookup failed', detail: `${lookup.error} Try again above.`, isBad: true }
  if (lookup.status !== 'done') return undefined
  const { match } = lookup
  const { confidence, type, naming } = match
  if (confidence === 'none') return { kind: 'none', label: 'No match', text: 'Not found on TMDB', detail: `${match.note ?? 'Nothing found.'} Use Search manually above to pick a match.`, isBad: true }
  if (confidence !== 'check') return undefined

  const doubt = match.doubt ?? { kind: 'match' as const, text: `May be the wrong ${type === 'movie' ? 'movie' : 'show'}` }
  // A season and episode typed on the Details tab answer these two.
  const isTyped = !!edit && !!seasonOf(edit, match) && !!episodeOf(edit, match) && !idsApply(edit, match)
  if (isTyped && (doubt.kind === 'number' || doubt.kind === 'missing')) return undefined

  const why = (match.note ?? "The app isn't sure this is the right one.").replace(/ (Check it is the right (one|episode)|Use Change match to pick the right episode)\./g, '')
  const typed = isTyped ? ` Details now says ${episodeCode(seasonOf(edit, match)!, episodeOf(edit, match)!)}, but the new name still comes from ${naming?.code ?? 'the match'}.` : ''
  const next = edit?.isIncluded
    ? " It's checked, so it's applied as it is. Use Change match above if it's wrong."
    : " Use Change match above to pick the right one, or check the file in the list if it's right."
  return { ...doubt, label: doubt.kind === 'match' ? 'Check match' : 'Check episode', detail: why + typed + next }
}

/**
 * Every file that needs review, by path. A file in the wrong folder only counts when the videos around it
 * are in place and it isn't set to move: a folder that's out of place as a whole says so in its own row.
 */
export const findProblems = ({ files, lookups, edits, locked, opts }: ProblemOptions): Map<string, Problem> => {
  const found = new Map<string, Problem>()
  for (const [dir, group] of groupByFolder(files)) {
    const isPartly = folderStatus({ group, lookups, edits, opts })?.status === 'partly'
    for (const file of group) {
      const lookup = lookups[file.path]
      if (!lookup || locked.has(file.path)) continue
      const edit = edits[file.path]
      const problem = matchProblem(lookup, edit)
      if (problem) {
        found.set(file.path, problem)
        continue
      }
      if (edit && lookup.status === 'done' && hasOpenSpotConflict({ file, edit, match: lookup.match })) {
        found.set(file.path, { kind: 'spot', label: 'Check .nfo', text: 'Two spots in its .nfo', detail: 'Its .nfo lists it both after one season and before another. Pick which one to keep on the .nfo tab.' })
        continue
      }
      if (!isPartly || !edit || edit.shouldMove || edit.moveChoice === 'stay' || lookup.status !== 'done') continue
      const target = moveTarget({ edit, match: lookup.match, opts })
      if (!target || inLayout(file.path, target)) continue
      // Same folder name, wrong show folder: naming the season wouldn't say what's off.
      const wanted = target.kind === 'movie' ? target.base : seasonFolderName(target)
      const place = wanted.toLowerCase() === baseName(dir).toLowerCase() ? `${target.base}\\${wanted}` : wanted
      found.set(file.path, {
        kind: 'folder',
        label: 'Wrong folder',
        text: `Belongs in ${place}`,
        detail: `This video is in ${baseName(dir) || parentDir(file.path)}, but it belongs in ${place}. Pick Move under Folder to put it there.`,
        place,
      })
    }
  }
  return found
}

/** Files with nothing left to do: matched, nothing to review, and their name, details and folder are as planned. */
export const findDone = ({ files, lookups, edits, locked, opts, problems }: ProblemOptions & { problems: Map<string, Problem> }): Set<string> => {
  const isDone = (file: MediaFile) => {
    const lookup = lookups[file.path]
    const edit = edits[file.path]
    if (!edit || lookup?.status !== 'done' || problems.has(file.path) || locked.has(file.path) || hasChanges(file, edit)) return false
    // In a folder that's out of place as a whole. The folder says so, but its files aren't done either.
    const target = moveTarget({ edit, match: lookup.match, opts })
    return !target || edit.moveChoice === 'stay' || inLayout(file.path, target)
  }
  return new Set(files.filter(isDone).map((f) => f.path))
}
