// Theme music and backdrops, which Jellyfin plays or shows while a series, season or movie is browsed.
// Each folder has its own (https://jellyfin.org/docs/general/server/media/shows):
//
//   Severance (2022)\theme.mp3                    the only song name that works outside "theme-music"
//   Severance (2022)\theme-music\theme-op.mp3     any number of songs, with any name
//   Severance (2022)\backdrops\S1Intro.mp4        any number of videos, with any name
//   Severance (2022)\backdrop.jpg, backdrop1.jpg  still pictures, numbered
//   Severance (2022)\extrafanart\beach.jpg        still pictures with any name (not in the docs, but Jellyfin reads it)
//   Severance (2022)\Season 2\theme.mp3           only for season 2, which otherwise plays the series' own
//
// Jellyfin shuffles them, whatever they're called. Adding never replaces anything: a taken name gets a
// number. A file is only replaced, renamed or deleted when the user picks that for it.

import { isSeasonFolder, seasonOfFolder } from './folderNames.ts'
import { baseName, isLibraryFolder, parentDir, showFolderAbove, type MoveTarget } from './library.ts'

/** Theme songs, theme videos (which Jellyfin reads from "backdrops") and backdrop images. */
export type ExtraKind = 'theme' | 'backdrops' | 'images'

export const EXTRA_KINDS: ExtraKind[] = ['theme', 'backdrops', 'images']

/** One change to a folder's songs, videos or pictures, made when changes are applied: add, delete, replace (both) or rename. */
export interface ExtraPick {
  kind: ExtraKind
  /** The file that's copied in. */
  path?: string
  /** The file that's deleted. With `path`, that one takes its place. */
  removes?: string
  /** The file that gets a new name. Never together with `path` or `removes`. */
  renames?: string
  /** What the new or renamed file is called, without its extension. */
  name?: string
  /** What was typed for a name of the user's own, as typed. Missing when `name` is a ready-made one. */
  custom?: string
  /** The user was told `removes` is deleted for good, because its drive has no Recycle Bin. */
  isPermanent?: boolean
}

/** What a folder has now, as full paths. */
export interface FoundExtras {
  theme: string[]
  backdrops: string[]
  images: string[]
  /** On a network drive, where a deleted file doesn't go to the Recycle Bin. */
  isPermanent?: boolean
  /** The folder is there but can't be read. */
  isUnreadable?: boolean
}

/** What's added to one folder. */
export interface ExtraStep {
  /** The folder it ends up in. */
  dir: string
  /** Where that folder is now, when it moves as a whole in the same go. */
  was?: string
  picks: ExtraPick[]
}

export interface PlannedExtra extends ExtraPick {
  dir: string
  /** The new file's place inside `dir`, e.g. "theme.mp3" or "theme-music/Opening.mp3". */
  to?: string
}

/** What a folder is to Jellyfin. "folder": nothing in it is matched yet. */
export type ExtrasLevel = 'series' | 'season' | 'movie' | 'folder'

export const AUDIO_EXTENSIONS = ['.mp3', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.wav', '.wma']

export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg']

export const THEME_FOLDER = 'theme-music'
export const BACKDROPS_FOLDER = 'backdrops'
/** The one place Jellyfin takes backdrop pictures with any name. */
export const IMAGES_FOLDER = 'extrafanart'


/** The address the window plays a file from. */
export const MEDIA_SCHEME = 'vmt-media'
export const mediaUrl = (path: string) => `${MEDIA_SCHEME}://file/${encodeURIComponent(path)}`

const extensionOf = (name: string) => /\.[^.\\/]+$/.exec(name)?.[0].toLowerCase() ?? ''

/** Whether Jellyfin plays this file as its folder's theme song: "theme.mp3", not "theme 2.mp3". */
export const isThemeSong = (name: string): boolean => /^theme\.[^.]+$/i.test(name) && AUDIO_EXTENSIONS.includes(extensionOf(name))

/**
 * Whether Jellyfin shows this picture, next to the videos, as a backdrop: "backdrop.jpg", "fanart-2.png",
 * "Akira (1988)-backdrop.jpg". "season02-fanart.jpg" in a series folder is the season's, so it's left out.
 */
export const isBackdropImage = (name: string): boolean => {
  if (!IMAGE_EXTENSIONS.includes(extensionOf(name)) || /^season/i.test(name)) return false
  const stem = stemOf(name)
  return /(^|-)(backdrop|fanart|background)-?\d*$/i.test(stem) || /^art-?\d*$/i.test(stem)
}

/** A filename without its extension. */
export const stemOf = (path: string): string => baseName(path).replace(/\.[^.]+$/, '')

const isNamedFolder = (name: string) => [THEME_FOLDER, BACKDROPS_FOLDER, IMAGES_FOLDER].includes(name.toLowerCase())

/** The folder a theme or backdrop belongs to: "Season 2" for "Season 2\\theme-music\\a.mp3". */
export const ownerOf = (path: string): string => {
  const dir = parentDir(path) ?? ''
  return isNamedFolder(baseName(dir)) ? (parentDir(dir) ?? dir) : dir
}

/** A file's place inside the folder it belongs to: "theme.mp3", "theme-music/a.mp3". */
export const placeOf = (path: string): string => {
  const above = baseName(parentDir(path) ?? '')
  return isNamedFolder(above) ? `${above.toLowerCase()}/${baseName(path)}` : baseName(path)
}

/** What two files can't share. The extension doesn't count: Jellyfin only takes one "backdrop", .jpg or .png. */
export const placeKey = (place: string): string => place.replace(/\.[^./]+$/, '').toLowerCase()

/** Drops what Windows doesn't allow in a filename. A dot in front would hide the file. */
export const cleanName = (name: string): string => name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/^[\s.]+|[\s.]+$/g, '')

/** Where a file with this name goes, by what Jellyfin reads. */
const folderFor = (kind: ExtraKind, name: string): string => {
  if (kind === 'backdrops') return `${BACKDROPS_FOLDER}/`
  if (kind === 'images') return /^backdrop\d*$/i.test(name) ? '' : `${IMAGES_FOLDER}/`
  return name.toLowerCase() === 'theme' ? '' : `${THEME_FOLDER}/`
}

interface NewPlaceOptions {
  kind: ExtraKind
  name: string
  ext: string
  /** The places in use, as placeKey gives them. */
  taken: Set<string>
}

/** The place for a file with this name, or the next free one when it's taken. */
const newPlace = ({ kind, name, ext, taken }: NewPlaceOptions): string => {
  const isTaken = (n: string) => taken.has((folderFor(kind, n) + n).toLowerCase())
  if (!isTaken(name)) return `${folderFor(kind, name)}${name}${ext}`
  // Pictures next to the videos only count with a number right after "backdrop".
  const next = (n: number) => (kind === 'images' && folderFor(kind, name) === '' ? `backdrop${n - 1}` : `${name} (${n})`)
  // "theme" can only be there once. The next one works in "theme-music" under the same name.
  const folder = kind === 'theme' ? `${THEME_FOLDER}/` : folderFor(kind, name)
  if (kind === 'theme' && !taken.has(folder + name.toLowerCase())) return `${folder}${name}${ext}`
  let n = 2
  while (taken.has((folder + next(n)).toLowerCase())) n++
  return `${folder}${next(n)}${ext}`
}

/** Tells the changes of one folder apart. */
export const pickKey = ({ path, removes, renames }: ExtraPick): string => [path, removes, renames].join('|')

/**
 * Where every picked file goes, in the order it's done: deleted files first, then renamed ones,
 * replacements and new ones, so each gets the name that was freed for it. `found` has what's in each
 * step's folder now.
 */
export const planExtras = (steps: ExtraStep[], found: FoundExtras[]): PlannedExtra[] =>
  steps.flatMap(({ dir, picks }, i) => {
    const here = EXTRA_KINDS.flatMap((kind) => found[i][kind])
    const taken = new Set(here.map((path) => placeKey(placeOf(path))))
    const isHere = (path: string) => here.some((p) => p.toLowerCase() === path.toLowerCase())
    const rank = (p: ExtraPick) => (p.renames ? 1 : !p.path ? 0 : p.removes ? 2 : 3)
    return [...picks]
      .sort((a, b) => rank(a) - rank(b))
      .map((pick): PlannedExtra => {
        const { kind, path, removes, renames } = pick
        // Frees the old name, unless that file is in another folder than the one that's changed.
        const old = removes ?? renames
        if (old && isHere(old)) taken.delete(placeKey(placeOf(old)))
        const source = path ?? renames
        if (!source) return { ...pick, dir }
        // Without a name of its own, a file that takes another's place takes its name too.
        const name = cleanName(pick.name ?? '') || stemOf(removes ?? source)
        const to = newPlace({ kind, name, ext: extensionOf(source), taken })
        taken.add(placeKey(to))
        // A renamed file stays in its folder, also when the videos leave it.
        return { ...pick, dir: renames && !isHere(renames) ? ownerOf(renames) : dir, to }
      })
  })

/** "S2Intro" for season 2, as in Jellyfin's example, or "Intro" for a series or movie. */
export const introName = (dir: string, season?: number): string => {
  const n = seasonOfFolder(baseName(dir)) ?? season
  return n === undefined ? 'Intro' : `S${n}Intro`
}

/** What a song's own name starts with. */
export const THEME_PREFIX = 'theme-'

/** The ready-made names, in the order they're offered. `isTaken` finds the next free number for a picture. */
export const readyNames = (kind: ExtraKind, intro: string, isTaken: (name: string) => boolean): string[] => {
  if (kind === 'theme') return ['theme', 'theme-op', 'theme-ed', intro, 'intro-song', 'outro-song']
  if (kind === 'backdrops') return [intro, 'opening', 'ending', 'bluray-menu']
  let n = 1
  while (isTaken(`backdrop${n}`)) n++
  // Jellyfin stops looking after 20.
  return n > 20 ? ['backdrop'] : ['backdrop', `backdrop${n}`]
}

/** Whether a name is in use in a folder, by where a file with that name would go. */
export const isNameTaken = ({ kind, name, taken }: Omit<NewPlaceOptions, 'ext'>): boolean => taken.has((folderFor(kind, name) + name).toLowerCase())

/** What a new file starts out as: "theme", then "theme-op" and "theme-ed", then its own name. */
export const startingName = ({ kind, path, intro, taken }: { kind: ExtraKind; path: string; intro: string; taken: Set<string> }): Pick<ExtraPick, 'name' | 'custom'> => {
  const isTaken = (name: string) => isNameTaken({ kind, name, taken })
  const ready = readyNames(kind, intro, isTaken)
  const name = (kind === 'theme' ? ready.slice(0, 3) : kind === 'backdrops' ? ready.slice(0, 1) : ready).find((n) => !isTaken(n))
  if (name) return { name }
  const custom = cleanName(stemOf(path)).replace(/^theme-/i, kind === 'theme' ? '' : '$&')
  return { custom, name: (kind === 'theme' ? THEME_PREFIX : '') + (custom || intro) }
}

/** The most common value. On a tie `preferred` wins, then the first one. */
export const mostCommon = <T>(values: T[], preferred?: T): T | undefined => {
  const counts = new Map<T, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  const most = Math.max(0, ...counts.values())
  if (preferred !== undefined && counts.get(preferred) === most) return preferred
  return [...counts].find(([, n]) => n === most)?.[0]
}

interface ExtrasLevelOptions {
  dir: string
  /** The videos directly in the folder, with the show or movie each belongs to. */
  videos: { path: string; target?: MoveTarget }[]
  /** Season folders are listed inside it. */
  hasSeasons?: boolean
}

/** What a folder's own theme and backdrops are for. Undefined when it holds more than one show or movie, or is a whole library. */
export const extrasLevel = ({ dir, videos, hasSeasons }: ExtrasLevelOptions): ExtrasLevel | undefined => {
  if (isLibraryFolder(baseName(dir)) || !parentDir(dir)) return undefined
  if (isSeasonFolder(baseName(dir))) return 'season'
  const targets = videos.flatMap(({ path, target }) => (target ? [{ path, target }] : []))
  if (new Set(targets.map(({ target }) => `${target.kind} ${target.tmdbId ?? target.base}`)).size > 1) return undefined
  if (hasSeasons) return 'series'
  if (!targets.length) return 'folder'
  if (targets[0].target.kind !== 'tv') return 'movie'
  const isShowFolder = targets.some(({ path, target }) => showFolderAbove(path, target)?.toLowerCase() === dir.toLowerCase())
  // Episodes of one season in a folder of their own, which "Move" turns into its season folder.
  return isShowFolder || new Set(targets.map(({ target }) => target.season)).size > 1 ? 'series' : 'season'
}

/** Everything picked for one folder, with the videos that decide where it belongs once they've moved. */
export interface PickedExtras {
  dir: string
  level: ExtrasLevel
  videos: { path: string; target?: MoveTarget }[]
  picks: ExtraPick[]
}

interface ExtrasHomeOptions extends Pick<PickedExtras, 'dir' | 'level' | 'videos'> {
  /** Where a video is after applying. */
  whereIs: (path: string) => string
}

/**
 * The folder a folder's theme and backdrops belong in once its videos have moved: where most of them
 * end up, so one special that goes to Season 00 doesn't take them along. The same folder if nothing moves.
 */
export const extrasHome = ({ dir, level, videos, whereIs }: ExtrasHomeOptions): string => {
  const homes = videos.map(({ path: from, target }) => {
    const to = whereIs(from)
    if (from.toLowerCase() === to.toLowerCase()) return dir
    const home = level === 'series' ? showFolderAbove(to, target) : undefined
    return home ?? parentDir(to) ?? dir
  })
  return mostCommon(homes, dir) ?? dir
}
