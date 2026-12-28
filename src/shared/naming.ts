// Filename styles offered in the "Name style" dropdown.
//
//   basic  MegaMan NT Warrior (2002) - S01E01.mp4
//   title  MegaMan NT Warrior (2002) - S01E01 - Jack In! MegaMan!.mp4
//   dub    MegaMan NT Warrior (2002) - S01E01 - Jack In! MegaMan! [English Dub].mp4
//   sub    MegaMan NT Warrior (2002) - S01E01 - Jack In! MegaMan! [English Sub].mp4
//   season Power Rangers Mystic Force - S14E01 - Broken Spell.mp4  (only when TMDB names the season)
//
// Jellyfin identifies episodes by the "S01E01" part and ignores the text
// after it, so every style is picked up the same way. The square brackets mark
// the version as a tag rather than part of the title.

export type NameStyle = 'basic' | 'title' | 'season' | 'dub' | 'sub'

export interface Naming {
  kind: 'movie' | 'tv'
  /** Show or movie name with year, e.g. "MegaMan NT Warrior (2002)". */
  base: string
  /** "S01E01" for episodes. */
  code?: string
  episodeTitle?: string
  /** The season's own name on TMDB, e.g. "Mystic Force". Missing when it's just "Season 14". */
  seasonTitle?: string
  /** "Series" when TMDB calls this show's seasons "Series 1", "Series 2" (Doctor Who). Missing means "Season". */
  seasonWord?: 'Series'
  /** True when the original language isn't English, so dub/sub versions exist. */
  isForeign?: boolean
  /** For one part of a multi-part episode: the part number and TMDB's own title, e.g. 1 and "Broken Spell (1)". */
  part?: { number: number; tmdbTitle: string }
  /** Movies only: which version the file is, from its name, e.g. "1080p" or "Directors Cut". */
  version?: string
  /** Movies only: which part of a movie split over several files, e.g. "cd1". */
  split?: string
}

export const NAME_STYLES: { id: NameStyle; label: string; isTvOnly?: boolean }[] = [
  { id: 'basic', label: 'Name and episode' },
  { id: 'title', label: 'With episode title', isTvOnly: true },
  { id: 'season', label: 'With season name', isTvOnly: true },
  { id: 'dub', label: 'English dub' },
  { id: 'sub', label: 'English sub' },
]

const VERSION_TAG: Partial<Record<NameStyle, string>> = { dub: '[English Dub]', sub: '[English Sub]' }
const MAX_TITLE = 80

/** Makes text safe to use in a filename on Windows and macOS. */
export const safeName = (s: string): string => {
  return s
    .replace(/\s*:\s*/g, ' - ')
    .replace(/[<>"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim()
}

/**
 * Styles that make sense for this file. Dub and sub only appear for shows and
 * movies not originally in English, or when the filename already says dub/sub.
 */
export const stylesFor = (naming: Naming, fileName = ''): NameStyle[] => {
  const hasVersions = naming.isForeign || detectVersion(fileName) !== undefined
  return NAME_STYLES.filter(
    (s) => (!s.isTvOnly || naming.kind === 'tv') && (hasVersions || !VERSION_TAG[s.id]) && (s.id !== 'season' || !!naming.seasonTitle),
  ).map((s) => s.id)
}

/**
 * Removes the "(1)" / "(2)" part markers TMDB adds to two-part episodes,
 * e.g. "Bad Wolf (1)" becomes "Bad Wolf". The SxxEyy code already tells them apart.
 */
export const cleanEpisodeTitle = (title: string): string => {
  return title.replace(/\s*\(\d{1,2}\)\s*$/, '').trim() || title
}

const PART_MARKER = /^(.*?)\s*\((\d{1,2})\)\s*$/

/** The part number TMDB put on an episode title, e.g. 2 for "Broken Spell (2)". */
export const partNumberOf = (title: string): number | undefined => {
  const m = PART_MARKER.exec(title)
  return m && m[1].trim() ? Number(m[2]) : undefined
}

/**
 * An episode title without TMDB's "(1)" / "(2)" marker. When other episodes in the season share the
 * title ("Broken Spell (1)" and "Broken Spell (2)"), it becomes "Broken Spell Part 1" so the parts
 * read differently in a list. A part whose title is its own just loses the marker.
 */
export const friendlyEpisodeTitle = (title: string, seasonTitles: string[]): string => {
  const m = PART_MARKER.exec(title)
  if (!m || !m[1].trim()) return title
  const base = m[1].trim()
  const sameName = seasonTitles.filter((t) => cleanEpisodeTitle(t).toLowerCase() === base.toLowerCase()).length > 1
  return sameName ? `${base} Part ${Number(m[2])}` : base
}

/**
 * A title with the "Part 1" this app adds taken off again (also the older "(Part 1)" form), to recognise
 * files named before it was added.
 */
export const withoutPartLabel = (title: string): string => title.replace(/\s*(\(Part \d{1,2}\)|Part \d{1,2})\s*$/i, '').trim() || title

/** "-cd1", which has to be the last thing in the name. */
const splitSuffix = ({ split }: Naming) => (split ? `-${split}` : '')

/** The new name without its extension; the file keeps its own extension. */
export const buildName = (naming: Naming, style: NameStyle): string => {
  // "With season name" swaps the year for the season's name: "Power Rangers Mystic Force".
  const series = naming.base.replace(/\s*\(\d{4}\)$/, '')
  const parts = [style === 'season' && naming.seasonTitle ? `${series} ${naming.seasonTitle}` : naming.base]
  if (naming.code) parts.push(naming.code)
  // Episode titles go in every style except "basic"; movies have none.
  if (style !== 'basic' && naming.kind === 'tv' && naming.episodeTitle) {
    let title = safeName(naming.episodeTitle)
    if (title.length > MAX_TITLE) title = title.slice(0, MAX_TITLE).replace(/\s+\S*$/, '')
    if (title) parts.push(title)
  }
  if (naming.version) parts.push(naming.version)
  const tag = VERSION_TAG[style]
  return `${parts.join(' - ')}${tag ? ` ${tag}` : ''}${splitSuffix(naming)}`
}

/** Splits "Name.mp4" into "Name" and ".mp4". */
export const splitExt = (fileName: string): { base: string; ext: string } => {
  const i = fileName.lastIndexOf('.')
  return i > 0 ? { base: fileName.slice(0, i), ext: fileName.slice(i) } : { base: fileName, ext: '' }
}

/**
 * Full filename from an edited name and the file's own extension. If the
 * extension was typed in as well, it isn't doubled up.
 */
export const withExt = (name: string, ext: string): string => {
  const clean = name.trim()
  return ext && clean.toLowerCase().endsWith(ext.toLowerCase()) ? clean : clean + ext
}

/**
 * Spots "dub" or "sub" in a filename, e.g. "MNTWS1E01DUB.mp4" or "Show 01 (Dubbed).mkv".
 * Bracketed release-group names like "[SubsPlease]" are ignored.
 */
export const detectVersion = (fileName: string): 'dub' | 'sub' | undefined => {
  const text = fileName.replace(/\.[^.]+$/, '').replace(/\[[^\]]*\]/g, ' ')
  if (/(?<![a-z])dub(?:bed)?(?![a-z])/i.test(text)) return 'dub'
  if (/(?<![a-z])sub(?:bed)?(?![a-z])/i.test(text)) return 'sub'
  return undefined
}

// ---- Filename patterns, typed in the folder panel ----
//
//   {series} ({year}) - S{season:00}E{episode:00} - {title}
//   -> Power Rangers (1993) - S14E05 - Whispering Voices
//
// ":00" pads the number to that many digits. A token with nothing to fill it (a movie's
// {season}, a missing episode title) is dropped along with the brackets or " - " around it.

export const PATTERN_TOKENS = ['{series}', '{year}', '{season_title}', 'S{season:00}E{episode:00}', '{season}', '{episode}', '{title}'] as const

/** Ready-made patterns matching the Name styles. */
export const PATTERN_PRESETS: { label: string; pattern: string }[] = [
  { label: 'Name and episode', pattern: '{series} ({year}) - S{season:00}E{episode:00}' },
  { label: 'With episode title', pattern: '{series} ({year}) - S{season:00}E{episode:00} - {title}' },
  { label: 'Without year', pattern: '{series} - S{season:00}E{episode:00} - {title}' },
  { label: 'With season name', pattern: '{series} {season_title} - S{season:00}E{episode:00} - {title}' },
  { label: 'English dub', pattern: '{series} ({year}) - S{season:00}E{episode:00} - {title} [English Dub]' },
  { label: 'English sub', pattern: '{series} ({year}) - S{season:00}E{episode:00} - {title} [English Sub]' },
]

export const DEFAULT_PATTERN = PATTERN_PRESETS[1].pattern

/** The values a pattern's tokens are filled with. */
export const patternValues = (naming: Naming): Record<string, string> => {
  const m = naming.base.match(/^(.*?)\s*\((\d{4})\)$/)
  const code = naming.code?.match(/S(\d+)E(\d+)/i)
  let title = naming.kind === 'tv' && naming.episodeTitle ? safeName(cleanEpisodeTitle(naming.episodeTitle)) : ''
  if (title.length > MAX_TITLE) title = title.slice(0, MAX_TITLE).replace(/\s+\S*$/, '')
  return {
    series: m ? m[1] : naming.base,
    year: m ? m[2] : '',
    season: code ? String(Number(code[1])) : '',
    episode: code ? String(Number(code[2])) : '',
    title,
    season_title: naming.seasonTitle ?? '',
  }
}

/** Fills in a pattern. Returns the name without extension, already safe for filenames. */
export const buildFromPattern = (naming: Naming, pattern: string): string => {
  const values = patternValues(naming)
  // Without a title, its dash goes too: "S01E02 - [English Dub]" would keep one otherwise.
  const used = values.title ? pattern : pattern.replace(/\s*-\s*\{title\}(?=\s*\[)/i, '')
  const filled = used.replace(/\{(\w+)(?::(0+))?\}/g, (whole, key: string, pad?: string) => {
    const v = values[key.toLowerCase()]
    if (v === undefined) return whole
    return pad && v ? v.padStart(pad.length, '0') : v
  })
  const name = safeName(
    filled
      // "SE" left over when there's no season or episode, e.g. a movie.
      .replace(/\s*-\s*SE(?=\s*\[)/g, '')
      .replace(/(^|[\s\-])SE(?=$|[\s\-])/g, '$1')
      .replace(/\(\s*\)|\[\s*\]/g, '')
      .replace(/(\s*-\s*){2,}/g, ' - ')
      .replace(/^\s*-\s*|\s*-\s*$/g, ''),
  )
  // Not something a pattern can leave out: without them, two versions or parts would get the same name.
  return name && `${name}${naming.version ? ` - ${naming.version}` : ''}${splitSuffix(naming)}`
}
