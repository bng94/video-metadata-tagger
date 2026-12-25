// Settings > Defaults: a made-up show, drawn as folders before and after, so each choice shows what it does.
// The names are the placeholders Jellyfin's own docs use. Built by the code that names real files.

import { seasonFolderName, showFolderName } from './library.ts'
import { buildFromPattern, buildName, type Naming } from './naming.ts'
import type { Defaults } from './defaults.ts'

export interface PreviewLine {
  depth: number
  /** The part that's as it was. */
  text: string
  /** The part a choice on the page added or changed. */
  added?: string
}

export interface PreviewTree {
  title: string
  lines: PreviewLine[]
}

const SHOW = 'Series Name A'
const BASE = `${SHOW} (2010)`
const SAMPLE_ID = 12345
const EPISODE: Naming = { kind: 'tv', base: BASE, code: 'S01E01', episodeTitle: 'Episode Title', seasonTitle: 'Season Title' }
const SPECIAL: Naming = { kind: 'tv', base: BASE, code: 'S00E01', episodeTitle: 'Some Special' }
const EPISODE_NOW = 'Episode 1'
const SPECIAL_NOW = 'Some Special'

/** "Season 1 - Title" as the part every name has, and what a choice put after it. */
const split = (depth: number, whole: string, start: string): PreviewLine => ({ depth, text: start, added: whole.slice(start.length) || undefined })

/** The show's folders now, and what the defaults make of them. With moving off, the second is what Move would give. */
export const defaultsPreview = (d: Defaults): [PreviewTree, PreviewTree] => {
  const fileLines = (depth: number, naming: Naming, now: string, isAsNow = false): PreviewLine[] => {
    if (isAsNow) return [{ depth, text: `${now}.mkv` }]
    const name = d.isRenaming ? (d.pattern.trim() && buildFromPattern(naming, d.pattern)) || buildName(naming, 'basic') : now
    const video: PreviewLine = name === now ? { depth, text: `${now}.mkv` } : { depth, text: '', added: `${name}.mkv` }
    return d.hasNfo ? [video, { depth, text: '', added: `${name}.nfo` }] : [video]
  }
  const flat = (isAsNow: boolean): PreviewLine[] => [
    { depth: 0, text: SHOW },
    ...fileLines(1, EPISODE, EPISODE_NOW, isAsNow),
    ...fileLines(1, SPECIAL, SPECIAL_NOW, isAsNow),
  ]

  const season = split(1, seasonFolderName({ season: 1, seasonLabel: d.hasSeasonTitle ? EPISODE.seasonTitle : undefined }), seasonFolderName({ season: 1 }))
  const episode = fileLines(2, EPISODE, EPISODE_NOW)
  const special = fileLines(2, SPECIAL, SPECIAL_NOW)
  const moved: PreviewLine[] = [
    split(0, showFolderName({ base: BASE, tmdbId: SAMPLE_ID, showPattern: d.showPattern }), SHOW),
    ...(d.isLeavingSpecials ? [season, ...episode, ...special] : [{ depth: 1, text: '', added: seasonFolderName({ season: 0 }) }, ...special, season, ...episode]),
  ]
  return d.isMoving
    ? [{ title: 'Now, for example', lines: flat(true) }, { title: 'After applying', lines: moved }]
    : [{ title: 'After applying', lines: flat(false) }, { title: 'If you pick Move for the folder', lines: moved }]
}
