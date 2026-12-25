// Recognises IDs and links pasted into the search box, so a user can point at
// the exact title (or episode) when a name search returns lookalikes.
//
//   tt0106064, https://www.imdb.com/title/tt0106064/          -> IMDb ID (a show, movie or episode)
//   https://www.themoviedb.org/tv/57243-doctor-who             -> TMDB TV show 57243
//   .../tv/57243-doctor-who/season/0/episode/44                -> that show, S00E44
//   57243-doctor-who, 57243-doctor-who/season/0/episode/44     -> the same, without the site
//   tmdb:57243                                                 -> TMDB ID (type from the toggle)
//   tvdb:76166                                                 -> TVDB ID
//
// A bare number ("1917", "24") is left as a title search, since many titles are numbers.

export type IdQuery =
  | { kind: 'imdb'; id: string }
  | {
      kind: 'tmdb'
      id: number
      /** From the link; missing means use the TV/Movie toggle. */
      type?: 'movie' | 'tv'
      /** The name part of a link ("doctor-who"), used to tell a show from a movie with the same ID. */
      slug?: string
      season?: number
      episode?: number
    }
  | { kind: 'tvdb'; id: string }

/** "/season/0/episode/44" or "/season/3" after a TMDB show. */
const SEASON_PART = String.raw`(?:/season/(\d+)(?:/episode/(\d+))?)?`
const TMDB_URL = new RegExp(String.raw`themoviedb\.org/(?:[a-z]{2}(?:-[a-z]{2})?/)?(movie|tv)/(\d+)(?:-([\w-]+))?` + SEASON_PART, 'i')
/** Without the site: "tv/57243", "57243-doctor-who", "57243-doctor-who/season/0/episode/44", "57243/season/1". */
const TMDB_PATH = new RegExp(String.raw`^/?(?:(movie|tv)/)?(\d+)(?:-([\w-]+))?` + SEASON_PART + String.raw`/?(?:[?#].*)?$`, 'i')

const num = (s: string | undefined) => (s === undefined ? undefined : Number(s))

export const parseIdQuery = (input: string): IdQuery | undefined => {
  const text = input.trim()

  const imdb = text.match(/\b(tt\d{7,9})\b/i)
  if (imdb) return { kind: 'imdb', id: imdb[1].toLowerCase() }

  const site = text.match(TMDB_URL)
  const path = site ? null : text.match(TMDB_PATH)
  // Without the site, a path needs "tv/" or "movie/", or a 3+ digit ID with a name or season after it.
  // So "1917", "24" and "9-1-1" stay title searches.
  const isPathId = !!path && (!!path[1] || (path[2].length >= 3 && (path[3] !== undefined || path[4] !== undefined)))
  const url = site ?? (isPathId ? path : null)
  if (url) {
    const season = num(url[4])
    return withoutUndefined<IdQuery>({
      kind: 'tmdb',
      id: Number(url[2]),
      // Only shows have seasons.
      type: (url[1]?.toLowerCase() as 'movie' | 'tv' | undefined) ?? (season !== undefined ? 'tv' : undefined),
      slug: url[3]?.toLowerCase(),
      season,
      episode: num(url[5]),
    })
  }

  const tmdbId = text.match(/^tmdb\s*[:#]?\s*(\d+)$/i)
  if (tmdbId) return { kind: 'tmdb', id: Number(tmdbId[1]) }

  const tvdb = text.match(/^tvdb\s*[:#]?\s*(\d+)$/i)
  if (tvdb) return { kind: 'tvdb', id: tvdb[1] }

  return undefined
}

/** Drops unset keys, so results compare and print cleanly. */
const withoutUndefined = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** A title search, with any year, season, episode or episode title the user typed into it pulled out. */
export interface TitleQuery {
  /** The show or movie name. */
  title: string
  year?: number
  /** 0 for "special" / "specials". */
  season?: number
  episode?: number
  /** Words after a season or episode keyword: "special last christmas" -> "last christmas". */
  episodeTitle?: string
}

/** "S00E44", "s1e5", "1x05". */
const EPISODE_CODES = [/\bs(\d{1,2})\s*e(\d{1,3})\b/i, /\b(\d{1,2})x(\d{2,3})\b/i]
/** A year on its own ("2005" or "(2005)"), 1900 to 2099. */
const YEAR = /\(?\b(19\d{2}|20\d{2})\b\)?/g
/**
 * Keywords that end the show's name. Each needs a name before it, so titles that start
 * with one ("Special Ops: Lioness", "Episodes") stay plain title searches.
 *   special(s)            -> season 0
 *   season 2, series 2    -> season 2 (a number is required: "A Series of Unfortunate Events" is a title)
 *   episode 5, ep 5       -> episode 5
 *   episode <name>        -> episode title, in any season
 */
const KEYWORD = /\s(?:specials?|(?:season|series)\s*\d{1,2}|(?:episode|ep)\b)/i

/** Words that can't be a whole name, so "the special" stays a title search. */
const FILLER = new Set(['the', 'a', 'an', 'my', 'our', 'your', 'his', 'her', 'their', 'this', 'that', 'last', 'first', 'next'])
const isName = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}']+/u).some((w) => w && !FILLER.has(w))

const tidy = (s: string) => s.replace(/^[\s\-–·,:|]+|[\s\-–·,:|]+$/g, '').replace(/\s+/g, ' ')

/** Reads the part after the show's name: "special last christmas", "season 2 episode 5", "episode the snowmen". */
const readKeywords = (rest: string) => {
  let text = ` ${rest} `
  let season: number | undefined
  let episode: number | undefined
  const special = text.match(/\s(?:special\s+season|specials?)\s/i)
  if (special) {
    season = 0
    text = text.replace(special[0], ' ')
  }
  const seasonNo = text.match(/\s(?:season|series)\s*(\d{1,2})\s/i)
  if (seasonNo) {
    season = Number(seasonNo[1])
    text = text.replace(seasonNo[0], ' ')
  }
  const episodeNo = text.match(/\s(?:episode|ep)\s*(\d{1,3})\s/i)
  if (episodeNo) {
    episode = Number(episodeNo[1])
    text = text.replace(episodeNo[0], ' ')
  }
  // "episode" followed by words: those words are the title.
  text = text.replace(/\s(?:episode|ep)\s/i, ' ')
  const episodeTitle = tidy(text) || undefined
  return { season, episode, episodeTitle }
}

/**
 * Splits a typed search into its parts, using only the words typed (nothing is known about any show):
 *   "doctor who 2005 s00e44"               -> doctor who, 2005, S00E44
 *   "doctor who 2005 special last christmas" -> doctor who, 2005, season 0, episode "last christmas"
 *   "doctor who special last christmas"     -> doctor who, season 0, episode "last christmas"
 *   "lost season 2 episode 5"               -> lost, S02E05
 * The year is the last one in the name part, taken only if a name is left without it.
 * ("Blade Runner 2049" gives 2049 as a year; the search retries with it in the title.)
 */
export const parseTitleQuery = (input: string): TitleQuery => {
  let text = input.trim()
  let season: number | undefined
  let episode: number | undefined
  let episodeTitle: string | undefined

  const code = EPISODE_CODES.map((p) => text.match(p)).find((m) => m && m.index !== undefined)
  if (code && code.index !== undefined) {
    season = Number(code[1])
    episode = Number(code[2])
    // In "Show - S01E05 - Episode name", the part after the code is the episode's name: keep the show.
    const before = tidy(text.slice(0, code.index))
    text = before || tidy(text.replace(code[0], ' '))
  } else {
    const keyword = text.match(KEYWORD)
    if (keyword && keyword.index !== undefined && isName(text.slice(0, keyword.index))) {
      ;({ season, episode, episodeTitle } = readKeywords(text.slice(keyword.index)))
      text = text.slice(0, keyword.index)
    }
  }

  let year: number | undefined
  const last = [...text.matchAll(YEAR)].at(-1)
  if (last && last.index !== undefined) {
    const without = text.slice(0, last.index) + ' ' + text.slice(last.index + last[0].length)
    if (tidy(without)) {
      year = Number(last[1])
      text = without
    }
  }
  const query: TitleQuery = { title: tidy(text), year, season, episode, episodeTitle }
  return Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined)) as unknown as TitleQuery
}
