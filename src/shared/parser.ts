// Turns a video filename (plus its folder names) into a title, year, season and episode.
//
// Handles the common naming styles:
//   The.Avengers.2012.1080p.BluRay.x264.mp4           -> movie, "The Avengers", 2012
//   Doctor.Who.S01E01.mp4 / Doctor Who 1x01.mkv         -> tv, S1 E1
//   Strange Days ... Season 1 Episode 05 Proper.mp4     -> tv, S1 E5
//   Akira (1988) - 1080p.mkv / Paprika (2006) cd1.avi   -> movie, with its version or part
//   [Group] Shingeki no Kyojin - 01 [1080p].mkv         -> tv, absolute episode 1
//   Season 2/E03.mp4 inside "Show Name" folder          -> tv, title from folder
//   Show Name/Season 1/01 - Pilot.mp4                   -> tv, show and season from the folders
//   Show (1993) [tmdbid-2328]/Season 14 - Label/x S14E01  -> tv, show and TMDB id from the folders, like Jellyfin

import type { ParsedName } from '@/types'
import { isSeasonFolder, seasonOfFolder, tmdbIdOfFolder } from './folderNames.ts'
import { movieTags } from './movieNames.ts'

/** Release-group and quality words that are never part of a title. */
const JUNK = new Set(
  [
    '480p', '576p', '720p', '1080p', '1080i', '2160p', '4k', 'uhd', 'hd', 'sd', 'fhd',
    'x264', 'x265', 'h264', 'h265', 'h.264', 'h.265', 'hevc', 'avc', 'xvid', 'divx', 'av1', 'vp9',
    'bluray', 'blu-ray', 'bdrip', 'brrip', 'bdremux', 'remux', 'webrip', 'web-dl', 'webdl', 'web',
    'hdtv', 'pdtv', 'dvdrip', 'dvd', 'dvdscr', 'hdrip', 'tvrip', 'vhsrip', 'amzn', 'nf', 'dsnp', 'hulu', 'hmax', 'atvp',
    'proper', 'repack', 'rerip', 'internal', 'limited', 'extended', 'unrated', 'remastered', 'uncut', 'dubbed', 'subbed',
    'aac', 'aac2', 'ac3', 'eac3', 'dd5', 'ddp5', 'dts', 'truehd', 'atmos', 'flac', 'mp3', 'opus', '5.1', '7.1', '2.0',
    '10bit', '8bit', 'hdr', 'hdr10', 'dv', 'sdr', 'multi', 'dual', 'audio',
  ].map((w) => w.toLowerCase()),
)

/** Library folder names that are never a show's title. */
const GENERIC_FOLDERS = new Set([
  'tv', 'tv shows', 'tvshows', 'shows', 'series', 'movies', 'films', 'videos', 'video', 'downloads', 'download',
  'anime', 'media', 'plex', 'jellyfin', 'complete', 'completed', 'new folder', 'desktop', 'documents', 'dubbed', 'subbed',
])
const YEAR = /\b(19[2-9]\d|20[0-4]\d)\b/

const stripBrackets = (s: string): string => {
  // Keep "(2005)" style years, drop everything else in brackets.
  return s
    // An episode number in brackets still counts: "Show - [2x01] - Title".
    .replace(/\[((?:S\d{1,2}\s?E|\d{1,2}x)\d{1,3})\]/gi, ' $1 ')
    .replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ')
    .replace(/\((?!(?:19|20)\d\d\))[^)]*\)/g, ' ')
}

const normalizeSeparators = (s: string): string => {
  // Dots and underscores between words become spaces; keep "h.264" style tokens readable.
  return s.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Removes junk words from the end of a title and tidies punctuation. */
export const cleanTitle = (raw: string): string => {
  const words = normalizeSeparators(raw.replace(/[()]/g, ' ')).split(' ')
  const kept: string[] = []
  let isDone = false
  words.forEach((w, i) => {
    const next = words[i + 1] ?? ''
    // A title can start with one of these words: "Web Therapy", "Dual Survival".
    const isTitleStart = i === 0 && /^[a-z]+$/i.test(w) && /[a-z0-9]/i.test(next) && !JUNK.has(next.toLowerCase())
    if (JUNK.has(w.toLowerCase()) && !isTitleStart) isDone = true
    if (!isDone) kept.push(w)
  })
  return kept
    .join(' ')
    .replace(/\s*[-–]\s*$/, '')
    .replace(/^\s*[-–]\s*/, '')
    .trim()
}

const splitYear = (title: string): { title: string; year?: number } => {
  const m = title.match(/^(.*\S)\s+\(?((?:19|20)\d\d)\)?$/)
  if (m) return { title: m[1].trim(), year: Number(m[2]) }
  return { title }
}

/**
 * @param fileName file name with extension, e.g. "Doctor.Who.S01E01.mp4"
 * @param folders  parent folder names, nearest first, e.g. ["Season 01", "Doctor Who"]
 */
export const parseFileName = (fileName: string, folders: string[] = []): ParsedName => {
  const base = fileName.replace(/\.[^.]+$/, '')
  const text = normalizeSeparators(stripBrackets(base))

  const tvPatterns: { re: RegExp; season: (m: RegExpMatchArray) => number | undefined; episode: (m: RegExpMatchArray) => number }[] = [
    // S01E05, also glued to other text as in "MNTWS1E01DUB".
    { re: /(?<!\d)S(\d{1,2})\s?-?\s?E(\d{1,4})(?!\d)/i, season: (m) => Number(m[1]), episode: (m) => Number(m[2]) },
    { re: /\b(\d{1,2})x(\d{1,3})\b/i, season: (m) => Number(m[1]), episode: (m) => Number(m[2]) },
    {
      re: /\b(?:season|series)\s*(\d{1,2})\s*[,-]?\s*(?:episode|ep)\s*(\d{1,4})\b/i,
      season: (m) => Number(m[1]),
      episode: (m) => Number(m[2]),
    },
    { re: /\b(?:episode|ep)\s*(\d{1,4})\b/i, season: () => undefined, episode: (m) => Number(m[1]) },
    { re: /(?:^|\s)E(\d{1,4})\b/, season: () => undefined, episode: (m) => Number(m[1]) },
    // Anime style: "Title - 01" or "Title - 01v2", with the number at the end. Not a year: "Avatar - 2009" is a movie.
    { re: /\s-\s(?!(?:19|20)\d\d$)(\d{1,4})(?:v\d)?$/, season: () => undefined, episode: (m) => Number(m[1]) },
  ]

  // Like Jellyfin: "Season 14 - Mystic Force" is season 14, whatever follows the number.
  const seasonIndex = folders.findIndex(isSeasonFolder)
  const seasonFromFolder = seasonIndex >= 0 ? seasonOfFolder(folders[seasonIndex]) : undefined
  // The nearest folder that isn't a season folder or a generic library folder is usually the show name.
  const showIndex = folders.findIndex((f) => f.trim() !== '' && !isSeasonFolder(f) && !GENERIC_FOLDERS.has(f.trim().toLowerCase()))
  const showFolder = showIndex >= 0 ? folders[showIndex] : undefined
  const folderTitle = showFolder ? splitYear(cleanTitle(stripBrackets(showFolder))) : undefined
  const tmdbId = showFolder ? tmdbIdOfFolder(showFolder) : undefined
  // A show folder right above a season folder is a library layout, so (like Jellyfin) its name is the
  // show and the filename's own title is only the fallback: "Power Rangers (1993)", not "Power Rangers Mystic Force".
  const isLibraryLayout = seasonIndex >= 0 && showIndex === seasonIndex + 1

  // "01.mp4", "01 - Pilot.mp4" or "01. Pilot.mp4" in "Breaking Bad\\Season 1". Only there, because elsewhere
  // a number at the start is as likely a title ("24", "300"), and not when it's the show's own name.
  const leading = text.match(/^\d{1,3}(?=$|\s?[-–]\s)/) ?? text.match(/^0\d{1,2}(?=\s)/) ?? (/^\d{1,3}\.\s/.test(base) ? text.match(/^\d{1,3}/) : null)
  if (isLibraryLayout && leading && leading[0] !== folderTitle?.title) {
    tvPatterns.push({ re: new RegExp(`^${leading[0]}`), season: () => undefined, episode: (m) => Number(m[0]) })
  }

  for (const p of tvPatterns) {
    const m = text.match(p.re)
    if (!m || m.index === undefined) continue
    const fromName = splitYear(cleanTitle(text.slice(0, m.index)))
    // "MNTWS1E01" style: the text glued to the episode code is a short code, not a searchable title.
    const isGlued = m.index > 0 && /[a-z]/i.test(text[m.index - 1])
    const isNameCode = !fromName.title || isGlued || /^[A-Z0-9]{2,6}$/.test(fromName.title)

    const primary = (isNameCode || isLibraryLayout) && folderTitle?.title ? folderTitle : fromName
    const other = primary === folderTitle ? fromName : folderTitle
    if (!primary.title) continue

    let season = p.season(m)
    let isAbsolute = false
    if (season === undefined) season = seasonFromFolder
    if (season === undefined) isAbsolute = true
    const rest = text.slice(m.index + m[0].length)
    const partLetter = rest.match(/^[a-d](?![a-z0-9])/i)?.[0]
    const after = partLetter ? rest.slice(1) : rest
    const isMultiEpisode = /^\s?-?\s?E\d{1,4}(?!\d)/i.test(after) || /^-\d{1,3}(?!\w)/.test(after)
    const named = isMultiEpisode ? undefined : after.match(/^\s*[-–]\s+(.+)$/)
    return {
      kind: 'tv',
      title: primary.title,
      year: primary.year ?? other?.year,
      altTitle: other?.title && other.title.toLowerCase() !== primary.title.toLowerCase() ? other.title : undefined,
      season,
      episode: p.episode(m),
      isAbsolute: isAbsolute || undefined,
      isMultiEpisode: isMultiEpisode || undefined,
      partLetter,
      episodeTitle: (named && cleanTitle(named[1])) || undefined,
      tmdbId,
    }
  }

  // In a season folder the id is the show's, so it says nothing about which movie this could be.
  const movieId = seasonIndex >= 0 ? undefined : tmdbId

  // Movie: title runs up to the last plausible year. "- 1080p", "cd1" and "3D HSBS" aren't part of it.
  const { rest, version, split } = movieTags(base)
  const movie = normalizeSeparators(stripBrackets(rest))
  const years = [...movie.matchAll(new RegExp(YEAR.source, 'g'))].filter((m) => (m.index ?? 0) > 0)
  if (years.length) {
    const y = years[years.length - 1]
    const title = cleanTitle(movie.slice(0, y.index))
    if (title) return { kind: 'movie', title, year: Number(y[1]), tmdbId: movieId, version, split }
  }

  const title = cleanTitle(movie)
  return { kind: title ? 'movie' : 'unknown', title, tmdbId: movieId, version, split }
}
