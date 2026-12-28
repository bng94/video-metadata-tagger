// The folder layout Jellyfin expects, which the "Move into folders" option builds:
//
//   TV Shows\Power Rangers (1993) [tmdbid-2328]\Season 14\Power Rangers (1993) - S14E05.mp4
//   TV Shows\Doctor Who (2005)\Season 00\Doctor Who (2005) - S00E66.mp4
//   Movies\Spirited Away (2001) [tmdbid-129]\Spirited Away (2001).mkv
//
// Each show folder is one series, so every season of a show has to sit in the same show folder.
// The ID tag in a new folder's name, "[tmdbid-2328]", tells Jellyfin exactly which TMDB entry it is.
// "Season 00" holds specials. A show folder that's already there is reused, with or without an ID.
//
// Paths are handled as text here so the window can show the destination too.

import type { MediaKind } from '@/types'
import { isSeasonFolder, seasonOfFolder, seasonStyleOf } from './folderNames.ts'

/** How new folders are named, set in the folder panel. */
export interface MoveOptions {
  /** e.g. "{series} ({year}) {id}" */
  showPattern: string
}

export const DEFAULT_SHOW_PATTERN = '{series} ({year}) {id}'

/** The show folder is always the series name; the year and the app's ID tag are optional. */
export const showPatternFor = ({ hasYear, hasId }: { hasYear: boolean; hasId: boolean }): string =>
  `{series}${hasYear ? ' ({year})' : ''}${hasId ? ' {id}' : ''}`

/** Which optional parts a show folder pattern has, for the year and ID checkboxes. */
export const showPatternParts = (pattern: string) => ({
  hasYear: /\{year\}/i.test(pattern),
  hasId: /\{(id|tmdbid)\}/i.test(pattern),
})

/** What the app needs to know to place one video. */
export interface MoveTarget {
  kind: MediaKind
  /** Show or movie name with year, already safe for filenames, e.g. "Power Rangers (1993)". */
  base: string
  tmdbId?: number
  /** Episodes only: the season it's tagged with. 0 is Specials. */
  season?: number
  /** The season's name on TMDB, e.g. "Mystic Force". Offered for the label; never added by itself. */
  seasonTitle?: string
  /** "Series" when TMDB numbers this show's seasons as series (Doctor Who). "Season" otherwise. */
  seasonWord?: SeasonWord
  /** The user's text after "Season 11 - ", e.g. "Ninja Storm". Empty or missing: just "Season 11". */
  seasonLabel?: string
  /** The label came from Settings > Defaults, so a folder that already holds this season is used whatever its label. */
  isLabelDefault?: boolean
  /** "Season 01" rather than "Season 1", kept from the folder's current name. */
  isSeasonPadded?: boolean
  /** The library folder the show folder goes in. Worked out from the video's location when missing. */
  root?: string
  /** Defaults to DEFAULT_SHOW_PATTERN. */
  showPattern?: string
}

export type SeasonWord = 'Season' | 'Series'

/** Length of the part of a path that can't be gone above: "C:\", "\\server\share" or "/". */
const rootLength = (p: string): number => {
  const unc = p.match(/^[\\/]{2}[^\\/]+[\\/]+[^\\/]+/)
  if (unc) return unc[0].length
  const drive = p.match(/^[A-Za-z]:[\\/]?/)
  if (drive) return drive[0].length
  return p.startsWith('/') ? 1 : 0
}

const lastSep = (p: string) => Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'))
const trimEnd = (p: string) => (p.length > rootLength(p) ? p.replace(/[\\/]+$/, '') : p)

/** The folder a path is in. Undefined at the top of a drive or network share. */
export const parentDir = (path: string): string | undefined => {
  const p = trimEnd(path)
  const r = rootLength(p)
  if (p.length <= r) return undefined
  const i = lastSep(p)
  if (i < r) return r ? p.slice(0, r) : undefined
  return p.slice(0, i)
}

/** A folder path with a separator at its end, for showing what's inside it. "Y:\\" already has one. */
export const withSeparator = (dir: string): string => (/[\\/]$/.test(dir) ? dir : `${dir}\\`)

/** Whether a path is `dir` itself or somewhere inside it. Letter case is ignored, as on Windows. */
export const isInFolder = (path: string, dir: string): boolean => {
  const d = trimEnd(dir).toLowerCase()
  const p = trimEnd(path).toLowerCase()
  const sep = d.includes('\\') || /^[a-z]:/.test(d) ? '\\' : '/'
  return p === d || p.startsWith(d.endsWith(sep) ? d : d + sep)
}

/** The last part of a path. The top of a drive has no name of its own, so it's shown as it is: "Y:\\". */
export const baseName = (path: string): string => {
  const p = trimEnd(path)
  return p.slice(lastSep(p) + 1) || p
}

export const joinPath = (dir: string, ...names: string[]): string => {
  const sep = dir.includes('\\') || /^[A-Za-z]:/.test(dir) ? '\\' : '/'
  return [dir.replace(/[\\/]+$/, ''), ...names].join(sep)
}


/** A folder named like a whole library, e.g. "TV Shows", rather than one show. */
export const isLibraryFolder = (name: string) => /^(tv|tv shows?|shows|series|anime|cartoons|kids|movies|films|videos|media)$/i.test(name)

/** Jellyfin's folder for clips that play behind a show. They aren't episodes, so they're never listed or matched. */
export const isBackdropsFolder = (name: string) => name.toLowerCase() === 'backdrops'

/** Folders of a drive or NAS itself: deleted files, old versions and thumbnails. Names starting with a dot are skipped anyway. */
const SYSTEM_FOLDERS = new Set(['#recycle', '$recycle.bin', '@recycle', 'recycler', '#snapshot', '@eadir', 'system volume information'])

/** A Blu-ray or DVD copied as it is. Its files only play with the names they have, so the app never touches them. */
export const isDiscFolder = (name: string) => /^(bdmv|video_ts)$/i.test(name)

const EXTRAS_FOLDERS = new Set(['behind the scenes', 'deleted scenes', 'interviews', 'scenes', 'samples', 'shorts', 'featurettes', 'clips', 'other', 'extras', 'trailers'])

/** A folder with one of Jellyfin's names for extras. It only means that inside a show, season or movie folder: see folderSkipper. */
export const isExtrasFolder = (name: string) => EXTRAS_FOLDERS.has(name.toLowerCase())

/** Folders a scan leaves out wherever they are, because their videos aren't episodes or movies of the library. */
export const isSkippedFolder = (name: string) => isBackdropsFolder(name) || isDiscFolder(name) || name.toLowerCase() === 'theme-music' || SYSTEM_FOLDERS.has(name.toLowerCase())

/** Whether a folder in a series' folder is offered for scanning: not hidden, and not one that only holds Jellyfin's extras, themes, images or previews. */
export const isListedFolder = (name: string) => !name.startsWith('.') && !isSkippedFolder(name) && !isExtrasFolder(name) && !/^(extrafanart|metadata)$|\.trickplay$/i.test(name)

/** The folders a video is in, nearest first. */
const foldersAbove = (path: string): string[] => {
  const dirs: string[] = []
  for (let dir = parentDir(path); dir; dir = parentDir(dir)) dirs.push(dir)
  return dirs
}

/**
 * The show folder a video is already somewhere inside, however deep: the outermost folder named for
 * its show, or else the one above its season folder. Undefined when neither is there.
 *   TV\Sherlock (2010)\Bonus\Disc 1\x.mp4 -> TV\Sherlock (2010)
 *   TV\Sherlock\Series 1\Extras\x.mp4    -> TV\Sherlock
 */
export const showFolderAbove = (videoPath: string, t?: Pick<MoveTarget, 'base' | 'tmdbId' | 'showPattern'>): string | undefined => {
  const dirs = foldersAbove(videoPath)
  if (t) {
    const named = showFolderName(t)
    const own = dirs.filter((dir) => isShowFolder({ folder: baseName(dir), base: t.base, tmdbId: t.tmdbId, named })).pop()
    if (own) return own
  }
  const season = dirs.find((dir) => isSeasonFolder(baseName(dir)))
  return season ? parentDir(season) : undefined
}

/**
 * A folder further up with just the show's name, no year: "Sherlock" for Sherlock (2010). It can be the
 * show's own folder, or one holding several shows ("Doctor Who" with Doctor Who (1963) and (2005) in it),
 * so the caller has to look inside.
 */
export const plainNameFolderAbove = (videoPath: string, t: Pick<MoveTarget, 'base' | 'tmdbId'>): string | undefined => {
  const series = folderValues(t).series.toLowerCase()
  return foldersAbove(videoPath)
    .filter((dir) => withoutIds(baseName(dir)).toLowerCase() === series)
    .pop()
}

/**
 * The library folder a video belongs in: the folder above its show folder, skipping a season folder.
 * With `t`, a show folder further up is found too, so a video in a subfolder doesn't get a second one.
 *   TV Shows\Power Rangers Mystic Force\Episode 01.mp4 -> TV Shows
 *   Y:\Doctor Who (2005)\Doctor Who Series 07\x.mp4   -> Y:\
 *   TV Shows\loose file.mp4                           -> TV Shows
 *   TV Shows\Sherlock (2010)\Bonus\Disc 1\x.mp4       -> TV Shows
 */
export const libraryRootOf = (videoPath: string, t?: Pick<MoveTarget, 'base' | 'tmdbId' | 'showPattern'>): string | undefined => {
  const show = showFolderAbove(videoPath, t)
  const above = show ? parentDir(show) : undefined
  if (above) return above
  let dir = parentDir(videoPath)
  if (!dir) return undefined
  if (isLibraryFolder(baseName(dir))) return dir
  if (isSeasonFolder(baseName(dir))) dir = parentDir(dir)
  return dir ? parentDir(dir) : undefined
}

/**
 * Fills a folder pattern. A token with no value is dropped with the brackets or " - " around it,
 * the same way filename patterns work. Unknown tokens are left as typed.
 */
export const fillFolder = (pattern: string, values: Record<string, string>): string => {
  return pattern
    .replace(/\{(\w+)(?::(0+))?\}/g, (whole, key: string, pad?: string) => {
      const v = values[key.toLowerCase()]
      if (v === undefined) return whole
      return pad && v ? v.padStart(pad.length, '0') : v
    })
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/(\s*-\s*){2,}/g, ' - ')
    .replace(/^\s*-\s*|\s*-\s*$/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim()
}

/** Jellyfin's ID tag for a folder name: "[tmdbid-2328]". */
export const idTag = (tmdbId: number | undefined) => (tmdbId ? `[tmdbid-${tmdbId}]` : '')

const folderValues = (t: Pick<MoveTarget, 'base' | 'tmdbId'>): Record<string, string> => {
  const m = t.base.match(/^(.*?)\s*\((\d{4})\)$/)
  return {
    series: m ? m[1] : t.base,
    year: m ? m[2] : '',
    // Kept apart from the bracket cleanup: "[tmdbid-2328]" must survive as typed.
    id: '\uE000',
    tmdbid: t.tmdbId ? String(t.tmdbId) : '',
  }
}

/** "Power Rangers (1993) [tmdbid-2328]". Falls back to the plain name if the pattern comes out empty. */
export const showFolderName = (t: Pick<MoveTarget, 'base' | 'tmdbId' | 'showPattern'>): string => {
  const filled = fillFolder(t.showPattern || DEFAULT_SHOW_PATTERN, folderValues(t))
  const tag = idTag(t.tmdbId)
  const name = filled.replace(/\s*\uE000/g, tag ? ` ${tag}` : '').trim()
  return name || t.base
}

/** A label typed for a season folder, made safe for a folder name. */
export const cleanSeasonLabel = (label: string | undefined): string =>
  (label ?? '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '')

/**
 * The season folder's name: always the season word and number first, so Jellyfin reads it,
 * then the user's label after " - ". "Season 11", "Season 11 - Ninja Storm", "Series 07".
 * Specials are "Season 00", which both apps read as season 0.
 */
export const seasonFolderName = (t: Pick<MoveTarget, 'season' | 'seasonWord' | 'seasonLabel' | 'isSeasonPadded'>): string => {
  const n = t.season !== undefined && !Number.isNaN(t.season) ? t.season : 0
  const number = n === 0 || t.isSeasonPadded ? String(n).padStart(2, '0') : String(n)
  const label = cleanSeasonLabel(t.seasonLabel)
  return `${t.seasonWord ?? 'Season'} ${number}${label ? ` - ${label}` : ''}`
}

/** A name without its ID tags: "Show (1993) [tmdbid-1]" and "Show (1993) {tmdb-1}" both give "Show (1993)". */
export const withoutIds = (folder: string) => folder.replace(/\s*(\[(tmdbid|tvdbid|imdbid)-[^\]]*\]|\{(tmdb|tvdb|imdb)-[^}]*\})/gi, '').trim()

/**
 * Whether an existing folder is this show's: the same TMDB ID in either app's spelling, or the same
 * name with any ID tags ignored. `named` is what the show folder pattern makes, which counts too.
 */
export const isShowFolder = ({ folder, base, tmdbId, named }: { folder: string; base: string; tmdbId?: number; named?: string }): boolean => {
  const lower = folder.toLowerCase()
  if (tmdbId && (lower.includes(`[tmdbid-${tmdbId}]`) || lower.includes(`{tmdb-${tmdbId}}`))) return true
  const plain = withoutIds(folder).toLowerCase()
  return plain === base.toLowerCase() || (!!named && plain === withoutIds(named).toLowerCase())
}

/**
 * Whether a video already sits where the layout puts it: in a Season folder inside its show folder,
 * or (movies) right in its movie folder. Used for the "In place" note, so it only looks at names.
 */
export const inPlace = (videoPath: string, t: MoveTarget): boolean => {
  const dir = parentDir(videoPath)
  if (!dir) return false
  const named = showFolderName(t)
  if (t.kind === 'movie') return isShowFolder({ folder: baseName(dir), base: t.base, tmdbId: t.tmdbId, named })
  const show = parentDir(dir)
  const isSeasonOk = t.season !== undefined && !Number.isNaN(t.season) && baseName(dir).toLowerCase() === seasonFolderName(t).toLowerCase()
  return isSeasonOk && !!show && isShowFolder({ folder: baseName(show), base: t.base, tmdbId: t.tmdbId, named })
}

/** A file's own answer to moving, picked in its panel. It wins over the folder and Settings. */
export type MoveChoice = 'stay' | 'move'

interface MoveDecision {
  path: string
  /** Missing when there's no match to place the video by. */
  target?: MoveTarget
  /** Missing: the file does what its folder does. */
  choice?: MoveChoice
  /** What the folder panel or Settings asks for. */
  isFolderMoving: boolean
}

/** Whether a video moves: its own choice first, then the folder's. Never when it's already in place. */
export const shouldMoveVideo = ({ path, target, choice, isFolderMoving }: MoveDecision): boolean =>
  choice !== 'stay' && (choice === 'move' || isFolderMoving) && !!target && !inPlace(path, target)

/**
 * Whether a folder name is one Jellyfin reads as this season: "Season 14", "Season 14 - Mystic Force",
 * "Season 00" or "Specials" for season 0. Looser than seasonFolderName, which decides what the folder is called.
 */
export const isSeasonFolderFor = (name: string, season: number): boolean => seasonOfFolder(name) === season

/**
 * Whether a video is already somewhere Jellyfin can read: its show folder, then a folder for
 * its season (any of the names isSeasonFolderFor accepts). It may still differ from the pattern.
 */
export const inLayout = (videoPath: string, t: MoveTarget): boolean => {
  if (inPlace(videoPath, t)) return true
  if (t.kind === 'movie' || t.season === undefined || Number.isNaN(t.season)) return false
  const dir = parentDir(videoPath)
  const show = dir ? parentDir(dir) : undefined
  return !!dir && !!show && isSeasonFolderFor(baseName(dir), t.season) && isShowFolder({ folder: baseName(show), base: t.base, tmdbId: t.tmdbId, named: showFolderName(t) })
}

/**
 * A folder already in the show folder that holds this season under a slightly different name:
 * the same number and label, but other padding or word ("Series 6", "Season 06" for "Series 06").
 * Moving into it keeps one folder per season instead of making a second one next to it.
 * A label nobody typed (isLabelDefault) doesn't have to match: any folder for the season will do.
 */
export const sameSeasonFolder = (names: string[], t: Pick<MoveTarget, 'season' | 'seasonLabel' | 'isLabelDefault'>): string | undefined => {
  if (t.season === undefined || Number.isNaN(t.season)) return undefined
  const label = cleanSeasonLabel(t.seasonLabel).toLowerCase()
  const sameSeason = names.filter((n) => seasonStyleOf(n)?.season === t.season)
  return sameSeason.find((n) => seasonStyleOf(n)!.label.toLowerCase() === label) ?? (t.isLabelDefault ? sameSeason[0] : undefined)
}

/**
 * The folder a video moves to. `existing` lists the folders already in the library folder,
 * so a show folder that's there gets reused. Throws a message the user can act on.
 */
export const destinationDir = ({ target: t, videoPath, existing }: { target: MoveTarget; videoPath: string; existing: string[] }): string => {
  const root = t.root || libraryRootOf(videoPath, t)
  if (!root) throw new Error("Couldn't tell which folder is the library. Pick it with Library folder.")
  if (t.kind === 'tv' && (t.season === undefined || Number.isNaN(t.season))) throw new Error('Needs a season number to pick the Season folder.')
  const named = showFolderName(t)
  const isThisShow = (folder: string) => isShowFolder({ folder, base: t.base, tmdbId: t.tmdbId, named })
  const place = (showDir: string) => (t.kind === 'tv' ? joinPath(showDir, seasonFolderName(t)) : showDir)
  // The library folder picked may be the show's own folder (or one of its Season folders) rather than
  // the folder above it. Use that show folder instead of making a second one inside it.
  if (isThisShow(baseName(root))) return place(root)
  const above = parentDir(root)
  if (t.kind === 'tv' && above && isSeasonFolder(baseName(root)) && isThisShow(baseName(above))) return place(above)
  const show = existing.find(isThisShow) ?? named
  return place(joinPath(root, show))
}
