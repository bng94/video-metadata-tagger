// What the dialog after applying says, and what "Try again" does.

import type { ApplyItem, ApplyResult, ApplyStep } from '../types/apply'

/** Where the file is now, whatever happened to it. */
export const pathNow = (r: ApplyResult): string => r.newPath ?? r.path

/** The parts asked for, in the order they're done. A folder that moved as a whole took the video along. */
export const partsOf = (item: ApplyItem, isMovedWithFolder?: boolean): ApplyStep[] => {
  const name = item.path.split(/[\\/]/).pop()
  const parts: (ApplyStep | false)[] = [
    Object.keys(item.fields).length > 0 && 'details',
    !!item.newName && item.newName !== name && 'rename',
    !!item.move && !isMovedWithFolder && 'move',
    !!item.nfo && 'nfo',
  ]
  return parts.filter((p) => p !== false)
}

/**
 * The results of trying again, put together with the ones before it: still by the path each file had at
 * first, with every part done so far. Files that weren't tried again keep the result they had.
 */
export const mergeResults = (before: ApplyResult[], again: ApplyResult[]): ApplyResult[] => {
  const byPath = new Map(again.map((r) => [r.path.toLowerCase(), r]))
  return before.map((b) => {
    const a = byPath.get(pathNow(b).toLowerCase())
    if (!a) return b
    return {
      ...a,
      path: b.path,
      newPath: a.newPath ?? b.newPath,
      done: [...new Set([...(b.done ?? []), ...(a.done ?? [])])],
      isMovedWithFolder: a.isMovedWithFolder || b.isMovedWithFolder,
    }
  })
}

/**
 * What's left to do for a file, from where it is now. `isRedo` asks for everything again, for a file
 * that was reported as done but didn't have it all when it was read back.
 */
export const remainingItem = ({ item, result, isRedo }: { item: ApplyItem; result: ApplyResult; isRedo?: boolean }): ApplyItem => {
  const isDone = (step: ApplyStep) => !isRedo && !!result.done?.includes(step)
  return {
    ...item,
    path: pathNow(result),
    fields: isDone('details') ? {} : item.fields,
    newName: isDone('rename') ? undefined : item.newName,
    move: isDone('move') || result.isMovedWithFolder ? undefined : item.move,
    nfo: isDone('nfo') ? undefined : item.nfo,
  }
}

export interface Tally {
  /** Every file that was to be updated. */
  total: number
  /** Files with nothing done. */
  notUpdated: number
  /** Files with only some of it done. */
  partly: number
  /** Files left out because the user stopped. */
  stopped: number
  /** Other things worth reading, such as a .nfo that was left alone. */
  notes: number
}

const files = (n: number) => `${n} file${n === 1 ? '' : 's'}`

/** The dialog's title: how many files still aren't right, or that they all are. */
export const reportTitle = ({ total, notUpdated, partly, stopped, notes }: Tally): string => {
  const left = notUpdated + partly
  if (stopped) return `Stopped: ${total - left - stopped} of ${files(total)} updated`
  if (left) {
    const what = !partly ? 'not updated' : !notUpdated ? 'partly updated' : 'not fully updated'
    if (total === 1) return `File ${what}`
    if (notUpdated === total) return `None of the ${total} files were updated`
    return left === total ? `All ${total} files ${what}` : `${left} of ${total} files ${what}`
  }
  const done = total === 0 ? 'Done' : total === 1 ? 'File updated' : `All ${total} files updated`
  return notes ? `${done}, ${notes} thing${notes === 1 ? '' : 's'} to check` : done
}

/** Files with the same problem and the same parts done, together, so it's said once. */
export const groupProblems = <T extends { error: string; parts: { id: ApplyStep; isDone: boolean }[] }>(problems: T[]): T[][] => {
  const groups = new Map<string, T[]>()
  for (const p of problems) {
    const key = JSON.stringify([p.error, p.parts.some((x) => x.isDone) ? p.parts : []])
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  return [...groups.values()]
}
