// Why a file needs review: one short line for the file list, and the groups a folder's panel sorts them into.

export type ProblemKind =
  /** The filename's title is another episode's on TMDB. */
  | 'episode'
  /** The filename's title isn't on TMDB's list at all. */
  | 'title'
  /** Two episodes in one file. */
  | 'several'
  /** A lettered part, "S07E05a". */
  | 'part'
  /** No season and episode number in the filename. */
  | 'number'
  /** TMDB doesn't list that episode. */
  | 'missing'
  /** Found by a name that's close, not the same. */
  | 'match'
  | 'folder'
  /** A special's .nfo lists it in two spots. */
  | 'spot'
  | 'none'
  | 'error'

/** What the match itself is unsure about, from the lookup. */
export interface Doubt {
  kind: ProblemKind
  /** Fits on one line of the file list. */
  text: string
  /** For kind "episode": how far the title's episode is from the file's number. -1 is the episode before. */
  offset?: number
}

export interface Problem extends Doubt {
  /** On the file's pill, e.g. "Check episode". */
  label: string
  /** The whole story, for the file's own panel. */
  detail: string
  isBad?: boolean
  /** For kind "folder": the folder it belongs in. */
  place?: string
}

export interface ProblemGroup {
  key: string
  title: string
  /** What to do about it. */
  hint: string
  isBad: boolean
  paths: string[]
}

const files = (n: number) => `${n} file${n === 1 ? '' : 's'}`

const howFar = (offset: number) => {
  if (Math.abs(offset) === 1) return offset < 0 ? 'the episode before' : 'the episode after'
  return `an episode ${Math.abs(offset)} ${offset < 0 ? 'earlier' : 'later'}`
}

const describeEpisodes = (found: Problem[]): Pick<ProblemGroup, 'title' | 'hint'> => {
  const n = found.length
  const [offset, ...others] = new Set(found.map((p) => p.offset))
  const isShifted = n > 1 && !!offset && !others.length
  return {
    title: `${n} title${n === 1 ? ' matches' : 's match'} ${isShifted ? howFar(offset) : 'another episode'}`,
    hint: `${isShifted ? `The files may be numbered ${Math.abs(offset)} too ${offset < 0 ? 'high' : 'low'}. ` : ''}Open a file and use Change match to pick the right episode.`,
  }
}

const describe = (kind: ProblemKind, found: Problem[]): Pick<ProblemGroup, 'title' | 'hint'> => {
  const n = found.length
  const isOne = n === 1
  switch (kind) {
    case 'episode':
      return describeEpisodes(found)
    case 'title':
      return { title: `${n} title${isOne ? ' differs' : 's differ'} from TMDB`, hint: "Open a file to compare them. Check it in the list if it's right." }
    case 'several':
      return { title: `${files(n)} hold${isOne ? 's' : ''} more than one episode`, hint: 'Only the first is matched, and the new name leaves out the rest.' }
    case 'part':
      return { title: `${files(n)} ${isOne ? 'has' : 'have'} a letter after the episode number`, hint: "The new name leaves it out. Check it's the right episode." }
    case 'number':
      return { title: `${files(n)} ${isOne ? 'has' : 'have'} no episode number`, hint: 'Open a file and use Change match to pick the episode.' }
    case 'missing':
      return { title: `${n} episode${isOne ? " isn't" : "s aren't"} on TMDB`, hint: 'Open a file and use Change match to pick another one.' }
    case 'match':
      return { title: `${n} match${isOne ? '' : 'es'} may be wrong`, hint: "Open a file and use Change match, or check it in the list if it's right." }
    case 'folder':
      return { title: `${n} video${isOne ? ' belongs' : 's belong'} in ${found[0].place}`, hint: `Pick Move under Move videos to put ${isOne ? 'it' : 'them'} there.` }
    case 'spot':
      return { title: `${files(n)} ${isOne ? 'has' : 'have'} two spots in the .nfo`, hint: 'Open a file, then pick which spot to keep on its .nfo tab.' }
    case 'none':
      return { title: `${files(n)} not found on TMDB`, hint: 'Open a file and use Search manually.' }
    case 'error':
      return { title: `${files(n)} couldn't be looked up`, hint: 'Open a file and click Try again.' }
  }
}

/** Sorts files by what's off, biggest group first. The same cause in several places, like two season folders, is a group each. */
export const groupProblems = (found: { path: string; problem: Problem }[]): ProblemGroup[] => {
  const groups = new Map<string, { path: string; problem: Problem }[]>()
  for (const item of found) {
    const key = `${item.problem.kind}:${item.problem.place ?? ''}`
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups]
    .map(([key, items]) => ({
      key,
      ...describe(items[0].problem.kind, items.map((i) => i.problem)),
      isBad: !!items[0].problem.isBad,
      paths: items.map((i) => i.path),
    }))
    .sort((a, b) => b.paths.length - a.paths.length)
}
