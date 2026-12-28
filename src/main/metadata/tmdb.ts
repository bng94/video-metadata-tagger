// Small TMDB client with an on-disk cache.
//
// Uses the API Read Access Token as a Bearer header, so the token never appears
// in URLs or logs. Responses are cached for a week in the app's data folder:
// rescanning a folder is instant and stays well inside TMDB's rate limits.

import { readFileSync, writeFileSync } from 'node:fs'
import { loadToken } from '@main/storage/token'
import { dataPath, TMDB_API_URL } from '@main/config'

const BASE = TMDB_API_URL
const TTL = 7 * 24 * 60 * 60 * 1000
const MAX_PARALLEL = 4

type CacheEntry = { at: number; data: unknown }
let cache: Record<string, CacheEntry> | undefined
let saveTimer: NodeJS.Timeout | undefined

const cacheFile = () => dataPath('tmdbCache')

const getCache = (): Record<string, CacheEntry> => {
  if (!cache) {
    try {
      cache = JSON.parse(readFileSync(cacheFile(), 'utf8'))
    } catch {
      cache = {}
    }
  }
  return cache!
}

const scheduleSave = (): void => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const now = Date.now()
    const c = getCache()
    for (const k of Object.keys(c)) if (now - c[k].at > TTL) delete c[k]
    try {
      writeFileSync(cacheFile(), JSON.stringify(c))
    } catch {
      // The cache only saves time: without it, the next run asks TMDB again.
    }
  }, 2000)
}

let active = 0
const queue: (() => void)[] = []
const slot = async <T>(fn: () => Promise<T>): Promise<T> => {
  while (active >= MAX_PARALLEL) await new Promise<void>((r) => queue.push(r))
  active++
  try {
    return await fn()
  } finally {
    active--
    queue.shift()?.()
  }
}

export class TmdbError extends Error {}
/** TMDB answered, and has nothing there. Unlike a lost connection or a rejected token. */
export class TmdbMissingError extends TmdbError {}

/** Undefined when TMDB doesn't have it. Any other problem is still thrown, so it isn't mistaken for "not on TMDB". */
export const orMissing = <T>(request: Promise<T>): Promise<T | undefined> =>
  request.catch((err) => {
    if (err instanceof TmdbMissingError) return undefined
    throw err
  })

/** Asks TMDB, with the token as a header. A lost connection gets a message the user can act on. */
const ask = async (url: URL | string, token: string): Promise<Response> => {
  try {
    return await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } })
  } catch (err) {
    throw new TmdbError("Couldn't reach TMDB. Check your internet connection.", { cause: err })
  }
}

const request = async <T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> => {
  const token = await loadToken()
  if (!token) throw new TmdbError('Add your TMDB token in Settings first.')
  const url = new URL(BASE + path)
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v))
  const key = url.pathname + url.search

  const hit = getCache()[key]
  if (hit && Date.now() - hit.at < TTL) return hit.data as T

  return slot(async () => {
    for (let attempt = 0; ; attempt++) {
      const res = await ask(url, token)
      if (res.status === 429 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)))
        continue
      }
      if (res.status === 401) throw new TmdbError('TMDB rejected the token. Check it in Settings.')
      if (res.status === 404) throw new TmdbMissingError('Not found on TMDB.')
      if (!res.ok) throw new TmdbError(`TMDB returned an error (${res.status}).`)
      const data = (await res.json()) as T
      getCache()[key] = { at: Date.now(), data }
      scheduleSave()
      return data
    }
  })
}

/** Checks a token without saving it. */
export const testToken = async (token: string): Promise<boolean> => {
  return (await ask(`${BASE}/authentication`, token)).ok
}

// ---- Response shapes (only the parts this app uses) ----

export interface TvResult { id: number; name: string; original_name: string; first_air_date?: string; popularity: number; overview?: string; poster_path?: string | null }
export interface MovieResult { id: number; title: string; original_title: string; release_date?: string; popularity: number; overview?: string; poster_path?: string | null }
export interface EpisodeResult { show_id: number; season_number: number; episode_number: number; name: string; overview?: string; air_date?: string }
interface Person { name: string; job?: string; department?: string; character?: string; order?: number }

export interface TvDetails {
  id: number
  name: string
  original_name?: string
  original_language?: string
  overview?: string
  poster_path?: string | null
  number_of_seasons?: number
  first_air_date?: string
  genres: { name: string }[]
  networks: { name: string }[]
  created_by: { name: string }[]
  seasons: { season_number: number; episode_count: number; air_date?: string | null; name?: string; overview?: string; poster_path?: string | null }[]
  content_ratings?: { results: { iso_3166_1: string; rating: string }[] }
  credits?: { cast: Person[]; crew: Person[] }
}

export interface Episode {
  id: number
  episode_number: number
  season_number: number
  name: string
  overview?: string
  air_date?: string
  crew: Person[]
  guest_stars: Person[]
}

export interface Season { season_number: number; name?: string; episodes: Episode[]; credits?: { cast: Person[]; crew: Person[] } }

export interface MovieDetails {
  id: number
  title: string
  original_title?: string
  original_language?: string
  release_date?: string
  overview?: string
  poster_path?: string | null
  tagline?: string
  genres: { name: string }[]
  production_companies: { name: string }[]
  credits?: { cast: Person[]; crew: Person[] }
  release_dates?: { results: { iso_3166_1: string; release_dates: { certification: string }[] }[] }
  imdb_id?: string | null
  external_ids?: ExternalIds
}

export interface ExternalIds { imdb_id?: string | null; tvdb_id?: number | null }

export const searchTv = (query: string, year?: number) =>
  request<{ results: TvResult[] }>('/search/tv', { query, first_air_date_year: year }).then((r) => r.results)

export const searchMovie = (query: string, year?: number) =>
  request<{ results: MovieResult[] }>('/search/movie', { query, year }).then((r) => r.results)

/** Finds TMDB entries from another site's ID: an IMDb ID (tt0106064) or a TVDB ID. */
export const findByExternalId = (id: string, source: 'imdb_id' | 'tvdb_id') =>
  request<{ movie_results: MovieResult[]; tv_results: TvResult[]; tv_episode_results: EpisodeResult[] }>(`/find/${id}`, { external_source: source })

export const tvDetails = (id: number) => request<TvDetails>(`/tv/${id}`, { append_to_response: 'content_ratings,credits' })

// Season credits give that season's cast and producers; show-level credits only cover the latest season.
export const tvSeason = (id: number, season: number) => request<Season>(`/tv/${id}/season/${season}`, { append_to_response: 'credits' })

export const movieDetails = (id: number) => request<MovieDetails>(`/movie/${id}`, { append_to_response: 'credits,release_dates,external_ids' })

export const episodeExternalIds = ({ id, season, episode }: { id: number; season: number; episode: number }) =>
  request<ExternalIds>(`/tv/${id}/season/${season}/episode/${episode}/external_ids`)
