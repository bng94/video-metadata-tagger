// Matches a parsed filename to a TMDB movie or episode and builds the field values.

import type { FieldValues } from '@shared/fields'
import { parseIdQuery, parseTitleQuery, type IdQuery } from '@shared/idquery'
import { buildName, cleanEpisodeTitle, friendlyEpisodeTitle, partNumberOf, safeName, type Naming } from '@shared/naming'
import type { Placement } from '@shared/nfo'
import type { Doubt } from '@shared/problems'
import { betterPick, choose, fromAnime, hasTitle, shouldTryAlt, shouldTryAnime, titleDoubt, yearOf, type SearchPick } from '@shared/pick'
import { seasonNamedIn } from '@shared/seasonNames'
import { plainTitle, titleOverlap } from '@shared/titles'
import type { Candidate, Match, MatchOverride, MediaFile, MediaKind, SearchRequest, SearchResponse } from '@/types'
import { findImdbTitle, type ImdbTitle } from '@main/metadata/imdbTitle'
import * as tmdb from '@main/metadata/tmdb'
import { basename, dirname } from 'node:path'

/** Unknown language counts as English, so dub/sub styles stay hidden. */
const isForeign = (lang?: string) => !!lang && lang !== 'en'

const RATING_COUNTRIES = ['US', 'GB', 'CA', 'AU']
const pad = (n: number) => String(n).padStart(2, '0')

const unique = (names: (string | undefined)[], max = 5) => [...new Set(names.filter(Boolean) as string[])].slice(0, max)
const joinList = (names: (string | undefined)[], max = 5) => unique(names, max).join('; ')

// ---- Finding the show or movie ----

interface AnimeTitles {
  titles: string[]
  isSameName: boolean
}

/**
 * Anime often has Japanese titles in filenames. AniList knows the English title. It answers with the closest
 * anime to any text at all, so `isSameName` says whether the anime really goes by the name asked for.
 */
const askAniList = async (query: string): Promise<AnimeTitles | undefined> => {
  try {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: 'query($s:String){Media(search:$s,type:ANIME){title{english romaji native} synonyms}}',
        variables: { s: query },
      }),
    })
    if (!res.ok) return undefined
    const json = (await res.json()) as { data?: { Media?: { title: { english?: string; romaji?: string; native?: string }; synonyms?: string[] } } }
    const anime = json.data?.Media
    if (!anime) return { titles: [], isSameName: false }
    const { english, romaji, native } = anime.title
    return {
      titles: unique([english, romaji]).filter((n) => !hasTitle([n], query)),
      isSameName: hasTitle([english, romaji, native, ...(anime.synonyms ?? [])], query),
    }
  } catch {
    return undefined
  }
}

const animeAnswers = new Map<string, Promise<AnimeTitles | undefined>>()

/** Asks once per title, not once per episode: AniList turns away more than a few dozen questions a minute. A failed one is asked again. */
const animeTitles = async (query: string): Promise<AnimeTitles> => {
  const known = animeAnswers.get(query) ?? askAniList(query)
  animeAnswers.set(query, known)
  const answer = await known
  if (!answer) animeAnswers.delete(query)
  return answer ?? { titles: [], isSameName: false }
}

const findShow = async (title: string, year?: number): Promise<SearchPick<tmdb.TvResult>> => {
  const options = { year, names: (r: tmdb.TvResult) => [r.name, r.original_name], date: (r: tmdb.TvResult) => r.first_air_date, label: 'show' }
  let results = await tmdb.searchTv(title, year)
  if (!results.length && year) results = await tmdb.searchTv(title)
  let pick = choose({ ...options, results, wanted: title })
  if (shouldTryAnime(pick, !!pick.result && isNamed(pick.result, title))) {
    const { titles, isSameName } = await animeTitles(title)
    for (const alt of titles) {
      const altPick = choose({ ...options, results: await tmdb.searchTv(alt), wanted: alt })
      if (altPick.result && (altPick.confidence === 'high' || !pick.result)) {
        pick = fromAnime(altPick, alt, isSameName)
        break
      }
    }
  }
  return pick
}

const findMovie = async (title: string, year?: number): Promise<SearchPick<tmdb.MovieResult>> => {
  let results = await tmdb.searchMovie(title, year)
  if (!results.length && year) results = await tmdb.searchMovie(title)
  return choose({ results, wanted: title, year, names: (r) => [r.title, r.original_title], date: (r) => r.release_date, label: 'movie' })
}

// ---- Building field values ----

const tvRating = (d: tmdb.TvDetails): string | undefined => {
  const list = d.content_ratings?.results ?? []
  for (const c of RATING_COUNTRIES) {
    const r = list.find((x) => x.iso_3166_1 === c && x.rating)
    if (r) return r.rating
  }
  return list.find((x) => x.rating)?.rating
}

const movieRating = (d: tmdb.MovieDetails): string | undefined => {
  const list = d.release_dates?.results ?? []
  for (const c of [...RATING_COUNTRIES, ...list.map((x) => x.iso_3166_1)]) {
    const cert = list.find((x) => x.iso_3166_1 === c)?.release_dates.find((r) => r.certification)?.certification
    if (cert) return cert
  }
  return undefined
}

// People who wrote this film or episode. Excludes credits like "Characters" or
// "Comic Book", which name the creators of the source material instead.
const WRITER_JOBS = new Set(['Writer', 'Screenplay', 'Teleplay', 'Story', 'Screenstory', 'Script'])
const isWriter = (c: { job?: string }) => !!c.job && WRITER_JOBS.has(c.job)

const castNames = (cast: { name: string; order?: number }[] = []) =>
  joinList([...cast].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).map((c) => c.name))

const clean = (values: FieldValues): FieldValues => {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined && v !== '')) as FieldValues
}

/** Absolute numbering (episode 30 of the whole show) to season and episode. */
const fromAbsolute = (d: tmdb.TvDetails, absolute: number): { season: number; episode: number } => {
  let left = absolute
  for (const s of d.seasons.filter((x) => x.season_number > 0).sort((a, b) => a.season_number - b.season_number)) {
    if (left <= s.episode_count) return { season: s.season_number, episode: left }
    left -= s.episode_count
  }
  return { season: 1, episode: absolute }
}

/**
 * Where a special aired among the regular episodes, from air dates. It goes before the
 * first regular episode that aired after it; if that episode opens a season, the special
 * goes after the season before instead (a Christmas special between series).
 */
const placeSpecial = async (show: tmdb.TvDetails, date: string): Promise<Placement | undefined> => {
  const regular = show.seasons.filter((x) => x.season_number > 0 && x.episode_count > 0).sort((a, b) => a.season_number - b.season_number)
  if (!regular.length) return undefined
  let start = 0
  regular.forEach((x, i) => {
    if (x.air_date && x.air_date <= date) start = i
  })
  for (let i = start; i < Math.min(start + 2, regular.length); i++) {
    const season = await tmdb.tvSeason(show.id, regular[i].season_number).catch(() => undefined)
    const next = season?.episodes
      .filter((x) => x.air_date)
      .sort((a, b) => a.episode_number - b.episode_number)
      .find((x) => x.air_date! > date)
    if (!next) continue
    if (next.episode_number === 1 && i > 0) return { season: regular[i - 1].season_number }
    return { season: regular[i].season_number, episode: next.episode_number }
  }
  return { season: regular[regular.length - 1].season_number }
}

const tvMatch = async (file: MediaFile, id: number, base: SearchPick<unknown>, season?: number, episode?: number): Promise<Match> => {
  const show = await tmdb.tvDetails(id)
  const showYear = yearOf(show.first_air_date)
  const showLabel = showYear ? `${show.name} (${showYear})` : show.name
  let note = base.note
  let s = season
  let e = episode
  if (e !== undefined && s === undefined) {
    const mapped = fromAbsolute(show, e)
    // TMDB numbers the episodes of some long shows on through every season: One Piece's season 21 holds episode 1000, not 109.
    const listed = (await tmdb.orMissing(tmdb.tvSeason(id, mapped.season)))?.episodes.map((x) => x.episode_number) ?? []
    if (!listed.includes(mapped.episode) && listed.includes(e)) mapped.episode = e
    if (mapped.season !== 1 || mapped.episode !== e) note = [note, `Episode ${e} counted from the start of the show is S${pad(mapped.season)}E${pad(mapped.episode)}.`].filter(Boolean).join(' ')
    s = mapped.season
    e = mapped.episode
  }
  if (s === undefined || e === undefined) {
    return { confidence: 'check', type: 'tv', id, label: showLabel, note: "Couldn't find a season and episode number in the filename.", doubt: { kind: 'number', text: 'No episode number found' }, values: {} }
  }

  const seasonData = await tmdb.orMissing(tmdb.tvSeason(id, s))
  const ep = seasonData?.episodes.find((x) => x.episode_number === e)
  // Prefer this season's people; fall back to the show-level lists. Specials come from every era of a show,
  // so theirs is the episode's own cast: the show-level cast is only the latest season's.
  const seasonOnly = seasonData?.credits?.cast ?? []
  const seasonCast = s === 0 ? (ep?.guest_stars?.length ? ep.guest_stars : seasonOnly) : seasonOnly.length ? seasonOnly : show.credits?.cast
  const producerJobs = (crew: { job?: string; name: string }[] = []) =>
    crew.filter((c) => c.job === 'Executive Producer' || c.job === 'Producer').map((c) => c.name)
  const seasonProducers = producerJobs(seasonData?.credits?.crew)
  const producers = seasonProducers.length ? seasonProducers : producerJobs(show.credits?.crew).concat(show.created_by.map((c) => c.name))
  const code = `S${pad(s)}E${pad(e)}`
  const seasonTitles = seasonData?.episodes.map((x) => x.name) ?? []
  const epName = ep?.name ? friendlyEpisodeTitle(ep.name, seasonTitles) : undefined
  const partNumber = ep?.name ? partNumberOf(ep.name) : undefined
  const values = clean({
    // Players show an episode's Title as its name; fall back to "Show S01E01".
    title: epName ?? `${show.name} ${code}`,
    comment: ep?.overview,
    artists: castNames(seasonCast),
    year: String(yearOf(ep?.air_date) ?? showYear ?? ''),
    genre: joinList(show.genres.map((g) => g.name)),
    directors: joinList(ep?.crew.filter((c) => c.job === 'Director').map((c) => c.name) ?? []),
    producers: joinList(producers, 4),
    writers: joinList(ep?.crew.filter(isWriter).map((c) => c.name) ?? []),
    publisher: show.networks[0]?.name,
    rating: tvRating(show),
    show: show.name,
    season: String(s),
    episode: String(e),
  })
  const naming: Naming = {
    kind: 'tv',
    base: `${safeName(show.name)}${showYear ? ` (${showYear})` : ''}`,
    code,
    episodeTitle: epName,
    // TMDB names most seasons just "Season 3" (or "Series 3"); only a real name like "Mystic Force" is kept.
    seasonTitle: seasonData?.name && !/^((season|series)\s*\d+|specials)$/i.test(seasonData.name.trim()) ? safeName(seasonData.name) : undefined,
    seasonWord: /^series\s*\d+$/i.test(seasonData?.name?.trim() ?? '') ? 'Series' : undefined,
    isForeign: isForeign(show.original_language),
    part: partNumber && ep ? { number: partNumber, tmdbTitle: ep.name } : undefined,
  }
  const rename = buildName(naming, 'basic') + file.ext
  // Episode IDs for .nfo files. Not essential, so a failure here doesn't fail the match.
  const external = ep ? await tmdb.episodeExternalIds({ id, season: s, episode: e }).catch(() => undefined) : undefined
  const placement = s === 0 && ep?.air_date ? await placeSpecial(show, ep.air_date).catch(() => undefined) : undefined
  return {
    placement,
    date: ep?.air_date || undefined,
    ids: ep ? { tmdb: ep.id, imdb: external?.imdb_id || undefined, tvdb: external?.tvdb_id || undefined } : undefined,
    naming,
    confidence: ep ? base.confidence : 'check',
    type: 'tv',
    id,
    label: `${showLabel} · ${code}${epName ? ` · ${epName}` : ''}`,
    note: ep ? note : [note, `TMDB has no ${code} for this show.`].filter(Boolean).join(' '),
    doubt: ep ? undefined : { kind: 'missing', text: `TMDB has no ${code}` },
    rename,
    values,
    // Only clear Subtitle once the episode title is in Title, so nothing is lost.
    clear: epName ? ['subtitle'] : undefined,
  }
}

const movieMatch = async (file: MediaFile, id: number, base: SearchPick<unknown>): Promise<Match> => {
  const m = await tmdb.movieDetails(id)
  const year = yearOf(m.release_date)
  const crew = m.credits?.crew ?? []
  const values = clean({
    title: m.title,
    comment: m.overview,
    artists: castNames(m.credits?.cast),
    year: year ? String(year) : undefined,
    genre: joinList(m.genres.map((g) => g.name)),
    directors: joinList(crew.filter((c) => c.job === 'Director').map((c) => c.name)),
    producers: joinList(crew.filter((c) => c.job === 'Producer').map((c) => c.name), 4),
    writers: joinList(crew.filter(isWriter).map((c) => c.name), 4),
    publisher: m.production_companies[0]?.name,
    rating: movieRating(m),
  })
  const naming: Naming = {
    kind: 'movie',
    base: `${safeName(m.title)}${year ? ` (${year})` : ''}`,
    isForeign: isForeign(m.original_language),
    version: file.parsed.version,
    split: file.parsed.split,
  }
  return {
    confidence: base.confidence,
    type: 'movie',
    id,
    label: year ? `${m.title} (${year})` : m.title,
    note: base.note,
    naming,
    rename: buildName(naming, 'basic') + file.ext,
    values,
    clear: ['subtitle'],
    date: m.release_date || undefined,
    ids: { tmdb: m.id, imdb: m.imdb_id || m.external_ids?.imdb_id || undefined },
  }
}

/**
 * A match by number only, when the filename says more than the number: the user decides. That's a file with two
 * episodes in it, a lettered part ("S07E05a"), or a title that TMDB gives to another episode.
 */
const withDoubts = async (file: MediaFile, match: Match, override?: MatchOverride): Promise<Match> => {
  if (override?.episode !== undefined || match.type !== 'tv' || match.confidence === 'none') return match
  const { isMultiEpisode, partLetter, episodeTitle } = file.parsed
  const season = Number(match.values.season)
  const episode = Number(match.values.episode)
  const notes: string[] = []
  const doubts: Doubt[] = []
  if (isMultiEpisode) {
    doubts.push({ kind: 'several', text: 'More than one episode in the file' })
    notes.push('This file holds more than one episode. Only the first is matched, and the new name leaves out the rest.')
  }
  if (partLetter && match.confidence === 'high') {
    doubts.push({ kind: 'part', text: `New name leaves out the "${partLetter}"` })
    notes.push(`The filename says ${file.parsed.episode}${partLetter}, but the new name leaves out the "${partLetter}". Check it is the right episode.`)
  }
  if (episodeTitle && match.id !== undefined && match.values.episode) {
    const listed = (await tmdb.orMissing(tmdb.tvSeason(match.id, season)))?.episodes ?? []
    const names = listed.map((x) => x.name)
    const episodes = listed.map((x) => ({ number: x.episode_number, title: friendlyEpisodeTitle(x.name, names) }))
    const doubt = titleDoubt({ fileTitle: episodeTitle, episode, episodes })
    if (doubt) {
      doubts.push(
        doubt.other === undefined
          ? { kind: 'title', text: 'Title differs from TMDB' }
          : { kind: 'episode', text: `Title matches episode ${doubt.other}`, offset: doubt.other - episode },
      )
      const where = doubt.other === undefined ? '' : ` On TMDB, "${episodeTitle}" is S${pad(season)}E${pad(doubt.other)}.`
      notes.push(`The filename says "${episodeTitle}", but S${pad(season)}E${pad(episode)} is "${episodes.find((x) => x.number === episode)?.title}".${where} Use Change match to pick the right episode.`)
    }
  }
  return notes.length ? { ...match, confidence: 'check', doubt: match.doubt ?? doubts[0], note: [match.note, ...notes].filter(Boolean).join(' ') } : match
}

/** The movie whose id is on the folder. Unsure when neither the folder nor the file has its name: the id may be a show's. */
const movieById = async (file: MediaFile, id: number): Promise<Match> => {
  const m = await tmdb.movieDetails(id)
  const places = [basename(dirname(file.path)), file.parsed.title].map(plainTitle)
  const isNamed = [m.title, m.original_title].some((t) => !!t && !!plainTitle(t) && places.some((p) => p.includes(plainTitle(t))))
  return movieMatch(file, id, isNamed ? { confidence: 'high' } : { confidence: 'check', note: `The folder's TMDB ID is for "${m.title}", which isn't the name of this file or folder.` })
}

export const lookup = async (file: MediaFile, override?: MatchOverride): Promise<Match> => withDoubts(file, await findMatch(file, override), override)

const findMatch = async (file: MediaFile, override?: MatchOverride): Promise<Match> => {
  const p = file.parsed
  if (override) {
    const base = { confidence: 'high' as const }
    if (override.type === 'movie') return movieMatch(file, override.id, base)
    const season = override.season ?? p.season
    const episode = override.episode ?? p.episode
    return tvMatch(file, override.id, base, p.isAbsolute && override.season === undefined ? undefined : season, episode)
  }
  // Like Jellyfin, a TMDB id on the show or movie folder ("Power Rangers (1993) [tmdbid-2328]") decides the
  // match outright. If TMDB has nothing of that kind under the id, fall back to searching by name.
  if (p.tmdbId && p.kind !== 'unknown') {
    const byId = await tmdb.orMissing(p.kind === 'tv' ? tvMatch(file, p.tmdbId, { confidence: 'high' }, p.season, p.episode) : movieById(file, p.tmdbId))
    // Not a show (or movie) id: search by name below.
    if (byId) return byId
  }
  if (p.kind === 'unknown' || !p.title) {
    return { confidence: 'none', label: 'No match', note: "Couldn't read a title from this filename.", values: {} }
  }
  if (p.kind === 'tv') {
    let pick = await findShow(p.title, p.year)
    // Fall back to the other title we have (the folder name, or the filename's own title).
    if (p.altTitle) {
      const titles = { title: p.title, altTitle: p.altTitle }
      if (shouldTryAlt(pick, { ...titles, isNamed: !!pick.result && isNamed(pick.result, p.title) })) pick = betterPick(pick, await findShow(p.altTitle, p.year), titles)
    }
    if (!pick.result) return { confidence: 'none', label: 'No match', note: `Nothing on TMDB for "${p.title}".`, values: {} }
    return tvMatch(file, pick.result.id, pick, p.season, p.episode)
  }
  const pick = await findMovie(p.title, p.year)
  if (!pick.result) {
    // Maybe it's a show without episode numbers in the name.
    return { confidence: 'none', label: 'No match', note: `Nothing on TMDB for "${p.title}".`, values: {} }
  }
  return movieMatch(file, pick.result.id, pick)
}

// ---- Manual search (Change match dialog) ----

const poster = (path?: string | null) => (path ? `https://image.tmdb.org/t/p/w92${path}` : undefined)

const tvCandidate = (r: tmdb.TvResult | tmdb.TvDetails): Candidate => {
  return {
    type: 'tv',
    id: r.id,
    name: r.name,
    originalName: r.original_name && r.original_name !== r.name ? r.original_name : undefined,
    year: yearOf(r.first_air_date),
    overview: r.overview,
    poster: poster(r.poster_path),
    url: `https://www.themoviedb.org/tv/${r.id}`,
  }
}

/** A show pinned to one of its seasons, with the season's own poster and description when it has them. */
const seasonCandidate = (show: tmdb.TvDetails, number: number): Candidate => {
  const whole = tvCandidate(show)
  const season = show.seasons.find((s) => s.season_number === number)
  // "Season 2" says nothing the number doesn't.
  const isNamed = !!season?.name && !/^(season|series)\s*\d+$/i.test(season.name.trim())
  return {
    ...whole,
    season: number,
    seasonName: isNamed ? season.name : undefined,
    seasonYear: yearOf(season?.air_date ?? undefined),
    overview: season?.overview || whole.overview,
    poster: poster(season?.poster_path) ?? whole.poster,
    url: `${whole.url}/season/${number}`,
  }
}

const movieCandidate = (r: tmdb.MovieResult | tmdb.MovieDetails): Candidate => {
  return {
    type: 'movie',
    id: r.id,
    name: r.title,
    originalName: r.original_title && r.original_title !== r.title ? r.original_title : undefined,
    year: yearOf(r.release_date),
    overview: r.overview,
    poster: poster(r.poster_path),
    url: `https://www.themoviedb.org/movie/${r.id}`,
  }
}

/** A title in TMDB's link form, which has a dash for an apostrophe: "Marvel's Daredevil" -> "marvel-s-daredevil". */
const slugOf = (name: string) => name.split(/['’‘`]/).map(plainTitle).filter(Boolean).join('-').replace(/ /g, '-')

/**
 * A TMDB ID or link. A link names its type; a bare ID tries the TV/Movie toggle first, then the other,
 * and the name in the link ("57243-doctor-who") picks between a show and a movie sharing the ID.
 * A link to a season or episode returns the show pinned to it.
 */
const searchByTmdbId = async (id: Extract<IdQuery, { kind: 'tmdb' }>, toggle: MediaKind): Promise<SearchResponse> => {
  const kinds: MediaKind[] = id.type ? [id.type] : toggle === 'tv' ? ['tv', 'movie'] : ['movie', 'tv']
  const found = (
    await Promise.all(
      kinds.map((k) => tmdb.orMissing(k === 'tv' ? tmdb.tvDetails(id.id).then(tvCandidate) : tmdb.movieDetails(id.id).then(movieCandidate))),
    )
  ).filter((c): c is Candidate => !!c)
  const named = id.slug ? found.filter((c) => [c.name, c.originalName].some((n) => n && slugOf(n) === id.slug)) : []
  const results = named.length ? named : found

  const what = id.type === 'movie' ? 'movie' : id.type === 'tv' ? 'TV' : ''
  const label = `TMDB ${what ? `${what} ` : ''}ID ${id.id}`
  const show = results.find((c) => c.type === 'tv')
  if (id.season === undefined || !show) return { results, matchedBy: label, isExact: true }

  const where = id.episode !== undefined ? `S${pad(id.season)}E${pad(id.episode)}` : `season ${id.season}`
  if (id.episode === undefined) return { results: [seasonCandidate(await tmdb.tvDetails(id.id), id.season)], matchedBy: `${label}, ${where}`, isExact: true }
  const season = await tmdb.orMissing(tmdb.tvSeason(id.id, id.season))
  const ep = season?.episodes.find((e) => e.episode_number === id.episode)
  if (!ep) return { results: [], matchedBy: `${label}, ${where}` }
  return { results: [{ ...show, season: id.season, episode: id.episode, episodeName: cleanEpisodeTitle(ep.name) }], matchedBy: `${label}, ${where}`, isExact: true }
}

/** Shows for a title from IMDb: a season with that name first, then the shows themselves. */
const searchShowsFor = async ({ name, year }: ImdbTitle['source']): Promise<Candidate[]> => {
  let shows = await tmdb.searchTv(name)
  // "power rangers mystic force" may only be found under a shorter name.
  if (!shows.some((r) => isNamed(r, name))) {
    const split = await splitAtShowName(name)
    shows = [...(split?.shows.filter((r) => isNamed(r, split.name)) ?? []), ...shows]
  }
  const unique = [...new Map(shows.map((r) => [r.id, r])).values()]
  const toCheck = unique.slice(0, SHOWS_TO_CHECK)
  const details = await Promise.all(toCheck.map((r) => tmdb.tvDetails(r.id).catch(() => undefined)))
  const seasons = details.flatMap((show) => {
    const season = show && seasonNamedIn({ title: name, showNames: [show.name, show.original_name], seasons: show.seasons })
    return season ? [seasonCandidate(show, season.season_number)] : []
  })
  return [...seasons, ...sameYearFirst(unique.map(tvCandidate), year)]
}

const searchMoviesFor = async ({ name, year }: ImdbTitle['source']) => sameYearFirst((await tmdb.searchMovie(name)).map(movieCandidate), year)

/** TMDB's order otherwise stays. */
const sameYearFirst = (found: Candidate[], year?: number) =>
  year === undefined ? found : found.toSorted((a, b) => Number(b.year === year) - Number(a.year === year))

/** TMDB has no link to this IMDb ID: searches by its title instead, so the results are guesses. */
const searchByImdbTitle = async (id: string, label: string): Promise<SearchResponse> => {
  const found = await findImdbTitle(id)
  const imdb = { url: imdbUrl(id), title: found?.source }
  if (!found?.type) return { results: [], matchedBy: label, imdb }
  const results = await (found.type === 'movie' ? searchMoviesFor(found.source) : searchShowsFor(found.source))
  return { results, matchedBy: label, imdb }
}

const imdbUrl = (id: string) => `https://www.imdb.com/title/${id}/`

const searchById = async (id: IdQuery, type: MediaKind): Promise<SearchResponse> => {
  if (id.kind === 'tmdb') return searchByTmdbId(id, type)

  const found = await tmdb.findByExternalId(id.id, id.kind === 'imdb' ? 'imdb_id' : 'tvdb_id')
  const label = `${id.kind === 'imdb' ? 'IMDb' : 'TVDB'} ID ${id.id}`
  const results: Candidate[] = [...found.tv_results.map(tvCandidate), ...found.movie_results.map(movieCandidate)]

  // An IMDb episode ID points at one episode: offer its show, pinned to that episode.
  for (const ep of found.tv_episode_results) {
    const show = tvCandidate(await tmdb.tvDetails(ep.show_id))
    results.push({ ...show, season: ep.season_number, episode: ep.episode_number, episodeName: cleanEpisodeTitle(ep.name) })
  }
  if (id.kind === 'imdb' && !results.length) return searchByImdbTitle(id.id, label)
  if (id.kind === 'imdb') return { results: results.map((c) => ({ ...c, imdbUrl: imdbUrl(id.id) })), matchedBy: label, isExact: true }
  return { results, matchedBy: label, isExact: true }
}

export const search = async (req: SearchRequest): Promise<SearchResponse> => {
  const id = parseIdQuery(req.query)
  if (id) return searchById(id, req.type)
  return searchByTitle(req)
}

/** How many shows to look inside for a typed episode (each season looked at is one TMDB request). */
const SHOWS_TO_CHECK = 4
/** With an episode title but no season, every season is read, so fewer shows. */
const SHOWS_TO_CHECK_ALL_SEASONS = 2
/** At most this many pinned episodes, so the shows themselves stay in view. */
const MAX_PINNED = 8

type TitleQuery = ReturnType<typeof parseTitleQuery>

/** "the specials", "season 2", or "any season", for a message. */
const describeWhere = (q: TitleQuery) => (q.season === 0 ? 'the specials' : q.season !== undefined ? `season ${q.season}` : 'any season')

/** "last christmas" finds "Last Christmas" and "Last Christmas (Part 1)"; "snowmen" finds "The Snowmen". */
const isTitleMatch = (name: string, wanted: string) => plainTitle(name).includes(plainTitle(wanted)) || titleOverlap(name, wanted) >= 0.6

interface EpisodeHit { show: tmdb.TvResult; ep: tmdb.Episode }

/** The shows to look inside: names equal to the typed one first, then names containing it. */
const showsToCheck = (shows: tmdb.TvResult[], q: TitleQuery, hintYear?: number): tmdb.TvResult[] => {
  const names = (r: tmdb.TvResult) => [r.name, r.original_name].filter(Boolean).map(plainTitle)
  const exact = shows.filter((r) => names(r).some((n) => n === plainTitle(q.title)))
  const containing = shows.filter((r) => !exact.includes(r) && names(r).some((n) => n.includes(plainTitle(q.title))))
  // The show from the file's year first, so the limit below never drops it.
  const isHint = (r: tmdb.TvResult) => (hintYear && yearOf(r.first_air_date) === hintYear ? 1 : 0)
  const pool = (exact.length || containing.length ? [...exact, ...containing] : shows).toSorted((a, b) => isHint(b) - isHint(a))
  const isAllSeasons = q.season === undefined && q.episode === undefined
  return pool.slice(0, isAllSeasons ? SHOWS_TO_CHECK_ALL_SEASONS : SHOWS_TO_CHECK)
}

/** Looks inside each show's season (or every season) for the typed episode number or title. */
const findEpisodes = async (shows: tmdb.TvResult[], q: TitleQuery): Promise<EpisodeHit[]> => {
  const perShow = await Promise.all(
    shows.map(async (show) => {
      try {
        const seasons =
          q.season !== undefined ? [q.season] : (await tmdb.tvDetails(show.id)).seasons.map((s) => s.season_number)
        const read = await Promise.all(seasons.map((n) => tmdb.tvSeason(show.id, n).catch(() => undefined)))
        return read
          .flatMap((season) => season?.episodes ?? [])
          .filter((ep) => (q.episode === undefined || ep.episode_number === q.episode) && (!q.episodeTitle || isTitleMatch(ep.name, q.episodeTitle)))
          .map((ep) => ({ show, ep }))
      } catch {
        return []
      }
    }),
  )
  return perShow.flat()
}

/**
 * A name search. A year typed in the text counts like the Year box. With keywords ("special",
 * "season 2", "episode 5", an episode title, or S01E05), it also looks inside the matching shows
 * and lists the episodes it finds first, pinned to them.
 */
const searchByTitle = async (req: SearchRequest): Promise<SearchResponse> => {
  const q = parseTitleQuery(req.query)
  const year = q.year ?? req.year
  const hasEpisodePart = q.season !== undefined || q.episode !== undefined || q.episodeTitle !== undefined

  if (req.type === 'movie') {
    // A movie has no seasons: search its name with any episode title ("doctor who last christmas").
    const name = [q.title, q.episodeTitle].filter(Boolean).join(' ')
    let found = await tmdb.searchMovie(name, year)
    // The number may belong to the title ("Blade Runner 2049"): try again with it back in.
    if (!found.length && q.year) found = await tmdb.searchMovie(`${name} ${q.year}`, req.year)
    if (!found.length && hasEpisodePart) found = await tmdb.searchMovie(req.query, req.year)
    return { results: found.map(movieCandidate) }
  }

  let shows = await tmdb.searchTv(q.title, year)
  if (!shows.length && q.year) shows = await tmdb.searchTv(`${q.title} ${q.year}`, req.year)
  if (hasEpisodePart) return (await withEpisodes({ req, q, shows })).response

  // No keyword ("doctor who last christmas"): when no show has the whole name, let TMDB say where it ends.
  const split = shows.some((r) => isNamed(r, q.title)) ? undefined : await splitAtShowName(q.title, year)
  if (!split) return { results: shows.map(tvCandidate) }
  const { response, hasEpisodes } = await withEpisodes({ req, q: { ...q, title: split.name, episodeTitle: split.rest }, shows: split.shows })
  const showName = split.shows.find((r) => isNamed(r, split.name))?.name ?? split.name
  if (hasEpisodes) return { ...response, note: `Read as the show "${showName}" with an episode called "${split.rest}".` }
  // The split was a guess: with no episode found, the plain results stand, or else the show it found.
  if (shows.length) return { results: shows.map(tvCandidate) }
  return { results: split.shows.map(tvCandidate), note: `No "${showName}" episode called "${split.rest}". Showing the show instead.` }
}

const isNamed = (r: tmdb.TvResult, name: string) => hasTitle([r.name, r.original_name], name)

/** How many shorter names to try (one TMDB search each, run together). */
const MAX_SPLITS = 6

/**
 * "doctor who last christmas" -> tries "doctor who last", "doctor who", ... on TMDB and takes the
 * longest that is exactly a show's name. Nothing about any show is built in: TMDB decides.
 */
const splitAtShowName = async (title: string, year?: number) => {
  const words = title.split(' ')
  const names = words
    .slice(1)
    .map((_, i) => words.slice(0, words.length - 1 - i).join(' '))
    .filter((name) => !/^(the|a|an)$/i.test(name))
    .slice(0, MAX_SPLITS)
  const results = await Promise.all(names.map((name) => tmdb.searchTv(name, year).catch(() => [])))
  const i = results.findIndex((shows, k) => shows.some((r) => isNamed(r, names[k])))
  if (i < 0) return undefined
  return { name: names[i], rest: words.slice(names[i].split(' ').length).join(' '), shows: results[i] }
}

interface WithEpisodesOptions {
  req: SearchRequest
  q: TitleQuery
  shows: tmdb.TvResult[]
}

/** Looks for the typed episode in the shows: the episodes found first, then the shows, then movies with that name. */
const withEpisodes = async ({ req, q, shows }: WithEpisodesOptions): Promise<{ response: SearchResponse; hasEpisodes: boolean }> => {
  const [hits, whole, movies] = await Promise.all([
    findEpisodes(showsToCheck(shows, q, req.hintYear), q),
    // A keyword may be part of a name ("The Special"): the whole text as a title too.
    tmdb.searchTv(req.query, req.year).catch(() => []),
    // And movies, for a special released as one ("doctor who last christmas").
    q.episodeTitle ? tmdb.searchMovie(`${q.title} ${q.episodeTitle}`).catch(() => []) : Promise.resolve([]),
  ])

  // The show from the file's year first ("Doctor Who (2005)" over the 1963 one), then an exact
  // episode title over a partial one, then the most popular show.
  const isHintYear = (r: tmdb.TvResult) => (req.hintYear && yearOf(r.first_air_date) === req.hintYear ? 1 : 0)
  const isExactTitle = (ep: tmdb.Episode) => (q.episodeTitle && plainTitle(ep.name) === plainTitle(q.episodeTitle) ? 1 : 0)
  const ranked = hits.sort(
    (a, b) => isHintYear(b.show) - isHintYear(a.show) || isExactTitle(b.ep) - isExactTitle(a.ep) || b.show.popularity - a.show.popularity,
  )
  const pinned: Candidate[] = ranked.slice(0, MAX_PINNED).map(({ show, ep }) => ({
    ...tvCandidate(show),
    season: ep.season_number,
    episode: ep.episode_number,
    episodeName: cleanEpisodeTitle(ep.name),
  }))
  // A season with no episode named ("doctor who specials"): the shows, pinned to that season.
  const seasonOnly: Candidate[] =
    q.season !== undefined && q.episode === undefined && !q.episodeTitle
      ? showsToCheck(shows, q, req.hintYear).map((show) => ({ ...tvCandidate(show), season: q.season }))
      : []

  const seen = new Set<number>()
  const plainShows = [...shows, ...whole].filter((r) => !seen.has(r.id) && seen.add(r.id)).map(tvCandidate)
  const response = {
    results: [...seasonOnly, ...pinned, ...plainShows, ...movies.map(movieCandidate)],
    note: pinned.length || seasonOnly.length ? undefined : `No episode matching that in ${describeWhere(q)}. Showing the shows instead.`,
  }
  return { response, hasEpisodes: pinned.length > 0 }
}
