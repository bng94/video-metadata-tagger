// Builds and updates .nfo files (the XML format Kodi and Jellyfin read).
//
// Movies use a <movie> root, episodes an <episodedetails> root. When a .nfo
// already exists, only the tags this app manages are replaced; everything else
// in it (artwork, ratings, custom tags) is kept as it was.

import type { FieldId, FieldValues } from './fields'

export type NfoKind = 'movie' | 'tv'

export interface NfoIds {
  tmdb?: number
  imdb?: string
  tvdb?: number
}

/**
 * Where a special (Season 0) sits among the regular episodes, so Jellyfin can list it
 * inside that season. With an episode: airs before it. Without one: airs after the season ends,
 * or before it starts when `start` is set. These are Jellyfin's "Airs before/after season/episode".
 */
export interface Placement {
  season: number
  episode?: number
  isSeasonStart?: boolean
}

export interface NfoData {
  kind: NfoKind
  /** A field with a value is written; '' removes its tag; a missing field leaves the .nfo's tag alone. */
  values: FieldValues
  /** IDs to write. Null removes every ID tag, for when the old ones may belong to another episode. */
  ids: NfoIds | null
  /** Episodes only. A placement writes the airs/display tags; null removes them; missing leaves them. */
  placement?: Placement | null
  /** Release date as YYYY-MM-DD. Null removes it, for when the old one may belong to another episode; missing leaves it. */
  date?: string | null
}

/** What happens to the .nfo: created, updated in place, switched from movie to episode (or back), or left alone. */
export type NfoStatus = 'new' | 'update' | 'convert' | 'skip'

export interface NfoPlan {
  status: NfoStatus
  /** The full file that will be written. Missing when status is "skip". */
  xml?: string
}

const ROOT: Record<NfoKind, string> = { movie: 'movie', tv: 'episodedetails' }

/** The .nfo tag for each field. Neither Jellyfin nor Kodi reads a subtitle or producer tag, so those aren't written. */
const TAG: Partial<Record<FieldId, string>> = {
  title: 'title',
  comment: 'plot',
  artists: 'actor',
  year: 'year',
  genre: 'genre',
  directors: 'director',
  writers: 'credits',
  publisher: 'studio',
  rating: 'mpaa',
  show: 'showtitle',
  season: 'season',
  episode: 'episode',
}
const TV_ONLY: FieldId[] = ['show', 'season', 'episode']
/** Whether a field has a place in the .nfo. */
export const isNfoField = (field: FieldId): boolean => !!TAG[field]
/** Jellyfin reads both sets; Kodi only reads the display ones. */
const PLACEMENT_TAGS = ['airsbefore_season', 'airsbefore_episode', 'airsafter_season', 'displayseason', 'displayepisode', 'displayafterseason']
/** The release date's tag. */
const DATE_TAG: Record<NfoKind, string> = { movie: 'premiered', tv: 'aired' }
/** Tags that only make sense for the other kind; dropped when a .nfo switches kind. */
const KIND_ONLY: Record<NfoKind, string[]> = {
  movie: ['premiered', 'set', 'tagline', 'originaltitle', 'sorttitle', 'top250', 'trailer'],
  tv: ['showtitle', 'season', 'episode', 'aired', ...PLACEMENT_TAGS],
}

/** Each spot is written twice: Jellyfin's own tags, then the display tags Kodi reads (Jellyfin reads them the same way). */
const placementElements = ({ season, episode, isSeasonStart }: Placement): string[] => {
  const before = [`<airsbefore_season>${season}</airsbefore_season>`]
  const display = [`<displayseason>${season}</displayseason>`]
  if (episode !== undefined) {
    return [...before, `<airsbefore_episode>${episode}</airsbefore_episode>`, ...display, `<displayepisode>${episode}</displayepisode>`]
  }
  if (isSeasonStart) return [...before, ...display]
  return [`<airsafter_season>${season}</airsafter_season>`, `<displayafterseason>${season}</displayafterseason>`]
}
const LISTS: FieldId[] = ['artists', 'genre', 'directors', 'producers', 'writers']

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** "&#39;" or "&#xE9;" as the character it stands for. One that isn't a character stays as written. */
const fromCode = (whole: string, code: number) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole)
const unesc = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (whole, n: string) => fromCode(whole, Number(n)))
    .replace(/&#x([\da-f]+);/gi, (whole, n: string) => fromCode(whole, parseInt(n, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
const split = (v: string) => v.split(';').map((x) => x.trim()).filter(Boolean)

const fieldsFor = (kind: NfoKind): FieldId[] => {
  return (Object.keys(TAG) as FieldId[]).filter((f) => kind === 'tv' || !TV_ONLY.includes(f))
}

/** The XML elements for one field, e.g. two <genre> tags for "Drama; Sci-Fi". */
const elements = (field: FieldId, value: string): string[] => {
  const tag = TAG[field]!
  const items = LISTS.includes(field) ? split(value) : [value.trim()].filter(Boolean)
  if (field === 'artists') return items.map((n) => `<actor>\n    <name>${esc(n)}</name>\n  </actor>`)
  return items.map((v) => `<${tag}>${esc(v)}</${tag}>`)
}

/** Every tag that holds a database ID. */
const ID_TAGS = ['uniqueid', 'id', 'imdbid', 'tmdbid']

const idElements = (ids: NfoIds | null, shouldMakeDefault: boolean): { type: string; xml: string }[] => {
  const list: [string, string | number | undefined][] = [
    ['tmdb', ids?.tmdb],
    ['imdb', ids?.imdb],
    ['tvdb', ids?.tvdb],
  ]
  return list
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([type, v]) => ({
      type,
      xml: `<uniqueid type="${type}"${shouldMakeDefault && type === 'tmdb' ? ' default="true"' : ''}>${esc(String(v))}</uniqueid>`,
    }))
}

const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>'

/** The <title> of an episode or movie .nfo, or undefined if it has none. */
export const nfoTitleOf = (xml: string): string | undefined => {
  const m = /<(?:episodedetails|movie)\b[\s\S]*?<title>([\s\S]*?)<\/title>/i.exec(xml)
  return m ? unesc(m[1]).trim() : undefined
}

/** A new .nfo from scratch. */
export const buildNfo = (data: NfoData): string => {
  const root = ROOT[data.kind]
  const body: string[] = []
  for (const f of fieldsFor(data.kind)) {
    const v = data.values[f]
    if (v) body.push(...elements(f, v))
  }
  if (data.date) body.push(`<${DATE_TAG[data.kind]}>${esc(data.date)}</${DATE_TAG[data.kind]}>`)
  if (data.kind === 'tv' && data.placement) body.push(...placementElements(data.placement))
  body.push(...idElements(data.ids, true).map((x) => x.xml))
  return `${HEADER}\n<${root}>\n${body.map((b) => `  ${b}\n`).join('')}</${root}>\n`
}

// ---- Reading an existing .nfo ----

interface Child {
  name: string
  attrs: string
  /** From the start of its line (so removing it leaves no blank line) to just after its end tag. */
  cutStart: number
  end: number
  inner: string
}

interface Parsed {
  rootName: string
  /** Where new elements go when nothing is replaced: after the last child, or after the open tag. */
  appendAt: number
  children: Child[]
}

const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/g

/** Where to cut an element that starts at `start`: from the line break before it, both characters of a Windows one. */
const cutStartOf = (text: string, start: number): number => {
  const lineStart = text.lastIndexOf('\n', start - 1)
  if (lineStart < 0 || text.slice(lineStart + 1, start).trim()) return start
  return text[lineStart - 1] === '\r' ? lineStart - 1 : lineStart
}

/** Finds the root element and its direct children. Undefined if this isn't a single well-formed XML document. */
const parse = (text: string): Parsed | undefined => {
  let depth = 0
  let root: Parsed | undefined
  let isRootClosed = false
  let current: { name: string; attrs: string; start: number; innerStart: number } | undefined
  let lastIndex = 0
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index!
    // Text outside the root must be blank: a release-group .nfo full of prose fails here.
    if (depth === 0 && text.slice(lastIndex, at).trim()) return undefined
    lastIndex = at + m[0].length
    const [, close, name, attrs, selfClose] = m
    if (!name) continue // comment, CDATA, declaration
    if (isRootClosed) return undefined // a second root, e.g. a multi-episode .nfo
    if (close) {
      depth--
      if (depth < 0) return undefined
      if (depth === 1 && current) {
        if (current.name !== name) return undefined
        root!.children.push({
          name,
          attrs: current.attrs,
          cutStart: cutStartOf(text, current.start),
          end: lastIndex,
          inner: text.slice(current.innerStart, at),
        })
        root!.appendAt = lastIndex
        current = undefined
      }
      if (depth === 0) isRootClosed = true
      continue
    }
    if (depth === 0) {
      if (selfClose) return undefined
      root = { rootName: name, appendAt: lastIndex, children: [] }
      depth = 1
      continue
    }
    if (depth === 1) {
      if (selfClose) {
        root!.children.push({ name, attrs, cutStart: cutStartOf(text, at), end: lastIndex, inner: '' })
        root!.appendAt = lastIndex
        continue
      }
      current = { name, attrs, start: at, innerStart: lastIndex }
      depth = 2
      continue
    }
    if (!selfClose) depth++
  }
  if (!root || !isRootClosed || text.slice(lastIndex).trim()) return undefined
  return root
}

/** The spots a special's .nfo gives it. There should be one at most; with both, only one can be right. */
const spotsIn = (xml: string): { after?: Placement; before?: Placement } => {
  const doc = parse(xml.replace(/^\uFEFF/, ''))
  if (doc?.rootName !== 'episodedetails') return {}
  const number = (...tags: string[]) => {
    const value = Number(doc.children.find((c) => tags.includes(c.name) && c.inner.trim())?.inner)
    return value > 0 ? value : undefined
  }
  const after = number('airsafter_season', 'displayafterseason')
  // Jellyfin also writes displayseason next to airsafter_season, for the same season. That isn't a second spot.
  const season = number('airsafter_season') ? number('airsbefore_season') : number('airsbefore_season', 'displayseason')
  const episode = number('airsbefore_episode', 'displayepisode')
  return {
    after: after ? { season: after } : undefined,
    before: !season ? undefined : episode ? { season, episode } : { season, isSeasonStart: true },
  }
}

/** The spot a special's .nfo gives it, or undefined if it has none. Jellyfin's tags, or Kodi's in their place. */
export const nfoPlacementOf = (xml: string): Placement | undefined => {
  const { after, before } = spotsIn(xml)
  return after ?? before
}

/** Both spots, when a .nfo says "after" and "before" at once. The first is the one nfoPlacementOf picks. */
export const nfoSpotConflictOf = (xml: string): [Placement, Placement] | undefined => {
  const { after, before } = spotsIn(xml)
  return after && before ? [after, before] : undefined
}

export const isSameSpot = (a: Placement | null | undefined, b: Placement | null | undefined): boolean =>
  !!a && !!b && a.season === b.season && a.episode === b.episode && !!a.isSeasonStart === !!b.isSeasonStart

const attr = (attrs: string, name: string) => new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(attrs)?.[1]

const actorNames = (children: Child[]) =>
  children.filter((c) => c.name === 'actor').map((c) => unesc(/<name>([\s\S]*?)<\/name>/.exec(c.inner)?.[1] ?? '').trim())

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/**
 * Works out what to write. A .nfo of the other kind (a movie .nfo next to what is now
 * an episode) is switched over: its root changes, tags and IDs that belonged to the old
 * match are dropped, and artwork and other tags are kept.
 */
export const planNfo = (existing: string | undefined, data: NfoData): NfoPlan => {
  if (existing === undefined) return { status: 'new', xml: buildNfo(data) }
  // Earlier versions of the app left extra "\r"s in files with Windows line breaks; they're taken out here.
  let text = existing.replace(/^\uFEFF/, '').replace(/\r{2,}\n/g, '\r\n')
  let doc = parse(text)
  const wanted = ROOT[data.kind]
  if (!doc || (doc.rootName !== 'movie' && doc.rootName !== 'episodedetails')) return { status: 'skip' }

  let status: NfoStatus = 'update'
  if (doc.rootName !== wanted) {
    const other: NfoKind = data.kind === 'tv' ? 'movie' : 'tv'
    const drop = new Set([...KIND_ONLY[other], ...ID_TAGS])
    const old = doc.rootName
    for (const c of [...doc.children].reverse()) if (drop.has(c.name)) text = text.slice(0, c.cutStart) + text.slice(c.end)
    text = text
      .replace(new RegExp(`<${old}(\\s[^>]*)?>`), (_, attrs = '') => `<${wanted}${attrs}>`)
      .replace(new RegExp(`</${old}>`), `</${wanted}>`)
    doc = parse(text)
    if (!doc) return { status: 'skip' }
    status = 'convert'
  }
  const xml = mergeInto(text, doc, data)
  return { status, xml }
}

/** An element without the differences that don't matter: indentation and how characters are escaped. */
const plain = (xml: string) => unesc(xml).replace(/\r\n?/g, '\n').trim()

const mergeInto = (text: string, doc: Parsed, data: NfoData): string => {
  const edits: { start: number; end: number; xml: string[] }[] = []
  const appended: string[] = []

  /** Replaces every child matching `isOld` with `xml`, placed where the first one was. */
  const replace = (isOld: (c: Child) => boolean, xml: string[]) => {
    const old = doc.children.filter(isOld)
    if (!old.length) return void appended.push(...xml)
    // The same tags with the same values: leave them exactly as they're written.
    if (old.length === xml.length && old.every((c, i) => plain(text.slice(c.cutStart, c.end)) === plain(xml[i]))) return
    old.forEach((c, i) => edits.push({ start: c.cutStart, end: c.end, xml: i === 0 ? xml : [] }))
  }

  for (const f of fieldsFor(data.kind)) {
    const v = data.values[f]
    if (v === undefined) continue
    const tag = TAG[f]!
    // Keep existing actor entries (with their roles and photos) if the names are the same.
    if (f === 'artists' && sameSet(actorNames(doc.children), split(v))) continue
    replace((c) => c.name === tag, elements(f, v))
  }

  if (data.date !== undefined) {
    const tag = DATE_TAG[data.kind]
    replace((c) => c.name === tag, data.date ? [`<${tag}>${esc(data.date)}</${tag}>`] : [])
  }

  // A spot that isn't touched here is still cut down to one when the .nfo has two, so none is ever saved with both.
  const placement = data.placement !== undefined ? data.placement : nfoSpotConflictOf(text)?.[0]
  if (data.kind === 'tv' && placement !== undefined) {
    replace((c) => PLACEMENT_TAGS.includes(c.name), placement ? placementElements(placement) : [])
  }

  if (data.ids === null) {
    for (const c of doc.children) if (ID_TAGS.includes(c.name)) edits.push({ start: c.cutStart, end: c.end, xml: [] })
  }
  const ids = idElements(data.ids, false)
  const hasOtherDefault = doc.children.some(
    (c) => c.name === 'uniqueid' && attr(c.attrs, 'default') === 'true' && !ids.some((i) => i.type === attr(c.attrs, 'type')),
  )
  for (const id of idElements(data.ids, !hasOtherDefault)) {
    replace((c) => c.name === 'uniqueid' && attr(c.attrs, 'type')?.toLowerCase() === id.type, [id.xml])
  }

  // New lines follow the file's own indentation and line breaks.
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const first = doc.children[0]
  const indent = (first && /^\r?\n([ \t]+)</.exec(text.slice(first.cutStart, first.end))?.[1]) || '  '
  const line = (xml: string) => `${eol}${indent}${xml.replace(/\n/g, eol)}`
  let out = text
  if (appended.length) edits.push({ start: doc.appendAt, end: doc.appendAt, xml: appended })
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, e.start) + e.xml.map(line).join('') + out.slice(e.end)
  }
  // An .nfo that had only a root on one line gets its closing tag back on its own line.
  return out.replace(new RegExp(`(\\S)</${doc.rootName}>\\s*$`), `$1${eol}</${doc.rootName}>${eol}`)
}
