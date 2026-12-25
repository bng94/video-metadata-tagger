// What a folder's name says about the videos in it, read the way Jellyfin reads it.
// Shared by the filename parser (to match files) and the library code (to place them).

/** Words that name a season folder, in the languages Jellyfin understands most often. */
const SEASON_WORDS = 'season|series|staffel|saison|temporada|stagione|seizoen'

/** "Season 14", "Season 14 - Mystic Force", "S14": the number comes first, anything after it is a label. */
const SEASON_FIRST = new RegExp(`^(?:${SEASON_WORDS}|s)\\s*(\\d{1,3})(?!\\d)(?:\\s*[-–:.,]\\s*.*|\\s.*)?$`, 'i')

/** "Power Rangers Mystic Force Season 14": a label first, then the season word and number. */
const SEASON_LAST = new RegExp(`\\b(?:${SEASON_WORDS})\\s*(\\d{1,3})\\s*$`, 'i')

/**
 * The season number a folder name stands for, or undefined if it isn't a season folder.
 * Like Jellyfin, it stops at the season word and its number and ignores the rest of the name.
 * "Specials" is season 0.
 *
 * @example seasonOfFolder('Season 14 - Power Rangers Mystic Force') // 14
 * @example seasonOfFolder('Power Rangers Mystic Force Season 14') // 14
 * @example seasonOfFolder('Power Rangers (1993) [tmdbid-2328]') // undefined
 */
export const seasonOfFolder = (name: string): number | undefined => {
  const trimmed = name.trim()
  if (/^specials?$/i.test(trimmed)) return 0
  const m = SEASON_FIRST.exec(trimmed) ?? SEASON_LAST.exec(trimmed)
  return m ? Number(m[1]) : undefined
}

export const isSeasonFolder = (name: string): boolean => seasonOfFolder(name) !== undefined

/**
 * The TMDB id tagged on a folder name: Jellyfin's "[tmdbid-2328]". Folders tagged "{tmdb-2328}" by
 * other tools are read too, so an existing show folder is still found and no second one is made.
 *
 * @example tmdbIdOfFolder('Power Rangers (1993) [tmdbid-2328]') // 2328
 */
export const tmdbIdOfFolder = (name: string): number | undefined => {
  const m = /\[tmdbid[-=](\d+)\]|\{tmdb-(\d+)\}/i.exec(name)
  return m ? Number(m[1] ?? m[2]) : undefined
}

/** How an existing season folder is written, so a rename keeps the user's own label and number style. */
export interface SeasonFolderStyle {
  season: number
  /** The text that isn't the season word and number, e.g. "Ninja Storm". Empty when there's none. */
  label: string
  /** "Season 01" rather than "Season 1". */
  isPadded: boolean
}

/**
 * Reads the label and number style of a season folder.
 *
 * @example seasonStyleOf('Season 11 - Ninja Storm') // { season: 11, label: 'Ninja Storm', isPadded: false }
 * @example seasonStyleOf('Power Rangers Mystic Force Season 14') // { season: 14, label: 'Power Rangers Mystic Force', isPadded: false }
 * @example seasonStyleOf('Season 03') // { season: 3, label: '', isPadded: true }
 */
export const seasonStyleOf = (name: string): SeasonFolderStyle | undefined => {
  const trimmed = name.trim()
  const season = seasonOfFolder(trimmed)
  if (season === undefined) return undefined
  if (/^specials?$/i.test(trimmed)) return { season, label: '', isPadded: true }
  const first = new RegExp(`^(?:${SEASON_WORDS}|s)\\s*(\\d{1,3})(.*)$`, 'i').exec(trimmed)
  if (first && SEASON_FIRST.test(trimmed)) {
    return { season, label: first[2].replace(/^[\s\-–:.,]+/, '').trim(), isPadded: /^0\d/.test(first[1]) }
  }
  const last = new RegExp(`^(.*?)\\b(?:${SEASON_WORDS})\\s*(\\d{1,3})\\s*$`, 'i').exec(trimmed)
  return { season, label: (last?.[1] ?? '').replace(/[\s\-–:.,]+$/, '').trim(), isPadded: /^0\d/.test(last?.[2] ?? '') }
}
