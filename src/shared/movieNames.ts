// What a movie's filename says besides its title, which its new name has to keep
// (https://jellyfin.org/docs/general/server/media/movies):
//
//   Akira (1988) - Directors Cut.mkv    a version, next to the movie's other ones
//   Paprika (2006)-cd2.avi              the second part of a movie split over several files
//   Perfect Blue (1997) 3D HSBS.mkv     how a 3D movie has to be played

import { buildFromPattern, buildName, detectVersion, type Naming, type NameStyle } from './naming.ts'

export interface MovieTags {
  /** The filename without its extension and without the tags below. */
  rest: string
  /** "1080p", "Directors Cut", "3D HSBS", "1080p 3D HSBS". */
  version?: string
  /** "cd1", "part2". */
  split?: string
}

const YEAR = String.raw`\((?:19|20)\d\d\)`
/** Labels that can't be a movie's subtitle, so they count without a year in front too. */
const KNOWN_LABEL = /^(\d{3,4}[pi]|4k|8k|uhd)\b|\b(cut|edition|extended|uncut|unrated|remastered|theatrical|imax)$/i

const SPLIT = /(?:[\s._-]+|(?<=[\])}]))[([]?(cd|dvd|part|pt|dis[ck])[\s._-]*(\d{1,2}|[a-d])[)\]]?$/i
const FORMAT_3D = /[\s._-]+3D[\s._-]+(hsbs|fsbs|htab|ftab|mvc)(?=$|[\s._-])/i

const splitOf = (name: string): { rest: string; split?: string } => {
  const m = SPLIT.exec(name)
  if (!m) return { rest: name }
  const word = m[1].toLowerCase()
  const rest = name.slice(0, m.index)
  // "DVD5" and "DVD9" are kinds of discs.
  if (word === 'dvd' && /dvd[59]\W?$/i.test(m[0])) return { rest: name }
  // "Kill Bill Part 2" is a movie of its own. After the year, "part 2" can't be the title anymore.
  if (/^(part|pt)$/.test(word) && !new RegExp(YEAR).test(rest) && !/[\s._-](19|20)\d\d(?=[\s._-]|$)/.test(rest)) return { rest: name }
  return { rest, split: word + m[2].toLowerCase() }
}

const labelOf = (name: string): { rest: string; label?: string } => {
  // After "(1988)", with or without an ID tag: any label, as Jellyfin takes any.
  const afterYear = new RegExp(String.raw`^(.*?\S\s*${YEAR}(?:\s*[\[{](?:tmdb|tvdb|imdb)[^\]}]*[\]}])?)\s*(.*)$`, 'i').exec(name)
  if (afterYear) {
    const [, rest, end] = afterYear
    const label = /^-\s+(.+)$/.exec(end)?.[1] ?? /^\[([^\]]+)\]$/.exec(end)?.[1] ?? /^[._]([^\s._]+)$/.exec(end)?.[1]
    if (!label || new RegExp(YEAR).test(label)) return { rest: name }
    // "- Anything" is a label. In brackets or after a dot it's as likely a release group.
    return end.startsWith('-') || KNOWN_LABEL.test(label) ? { rest, label } : { rest: name }
  }
  const last = /^(.*\S)\s+-\s+(.+)$/.exec(name)
  return last && KNOWN_LABEL.test(last[2]) && !new RegExp(YEAR).test(last[2]) ? { rest: last[1], label: last[2] } : { rest: name }
}

/** Reads the tags from a movie's filename, without its extension. */
export const movieTags = (base: string): MovieTags => {
  const { rest: whole, split } = splitOf(base)
  const format = FORMAT_3D.exec(whole)
  const flat = format ? (whole.slice(0, format.index) + whole.slice(format.index + format[0].length)).trim() : whole
  const { rest, label } = labelOf(flat)
  // Dub and sub are Name styles, which add their own tag.
  const own = label?.replace(/\s*\[English (Dub|Sub)\]/gi, '').trim()
  const version = [own && !detectVersion(own) ? own : '', format ? `3D ${format[1].toUpperCase()}` : ''].filter(Boolean).join(' ')
  return { rest, version: version || undefined, split }
}

/** How a movie file gets its name, to build it again with its folder's name in front. */
export interface VersionFile {
  path: string
  /** The movie, by its TMDB ID. */
  id: number
  /** The name of the movie's own folder, where the file is or will be. Missing when it isn't in one. */
  folder?: string
  naming: Naming
  style: NameStyle
  pattern?: string
  /** A name the app doesn't build, typed or kept. */
  fixed?: string
}

const nameOf = ({ naming, style, pattern }: VersionFile, base: string): string => {
  const named = { ...naming, base }
  return (pattern !== undefined && buildFromPattern(named, pattern)) || buildName(named, style)
}

/**
 * The new names of movie files, by path. Jellyfin only shows files as versions of one movie when each name
 * starts with exactly the folder's name, so with more than one version there, the ID tag goes in front too:
 *   Akira (1988) [tmdbid-149]\Akira (1988) [tmdbid-149] - 1080p.mkv
 */
export const versionNames = (files: VersionFile[]): Map<string, string> => {
  const kinds = new Map<string, Set<string>>()
  const keyOf = (f: VersionFile) => `${f.id}|${f.folder?.toLowerCase()}`
  for (const f of files) {
    const kind = (f.fixed && splitOf(f.fixed).rest) ?? nameOf({ ...f, naming: { ...f.naming, split: undefined } }, f.naming.base)
    kinds.set(keyOf(f), (kinds.get(keyOf(f)) ?? new Set()).add(kind.toLowerCase()))
  }
  return new Map(
    files.filter((f) => f.fixed === undefined).map((f) => [f.path, nameOf(f, f.folder && kinds.get(keyOf(f))!.size > 1 ? f.folder : f.naming.base)]),
  )
}
