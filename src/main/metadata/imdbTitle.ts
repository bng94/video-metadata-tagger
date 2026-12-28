// What an IMDb ID stands for, when TMDB has no link to it. IMDb doesn't let apps read its pages, so the
// title comes from Wikidata, and the picture and description from the Wikipedia article it links to.

import type { MediaKind, SourceTitle } from '@/types'

/** Answers in one request, but is sometimes too busy to. */
const QUERY_URL = 'https://query.wikidata.org/sparql'
/** Quick and steady, but needs three requests and allows only about ten a minute. So it's the second choice. */
const API_URL = 'https://www.wikidata.org/w/api.php'
const WIKIPEDIA_URL = 'https://en.wikipedia.org'
/** How long to wait before trying the other service. */
const TIMEOUT = 4000
/** Wikimedia asks apps to say what they are. */
const HEADERS = { 'User-Agent': 'MediaTagger/1.0 (desktop app)', Accept: 'application/json' }

export interface ImdbTitle {
  source: SourceTitle
  /** Missing for a single episode: its name finds unrelated shows. */
  type?: MediaKind
}

/** Q11424 is "film", Q1983062 is "episode". */
const queryFor = (id: string) => `SELECT ?iLabel ?isFilm ?isEpisode (MIN(YEAR(?date)) AS ?year) (SAMPLE(?page) AS ?article) WHERE {
  ?i wdt:P345 "${id}".
  BIND(EXISTS { ?i wdt:P31/wdt:P279* wd:Q11424 } AS ?isFilm)
  BIND(EXISTS { ?i wdt:P31/wdt:P279* wd:Q1983062 } AS ?isEpisode)
  OPTIONAL { ?i wdt:P577|wdt:P580 ?date }
  OPTIONAL { ?page schema:about ?i; schema:isPartOf <${WIKIPEDIA_URL}/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
} GROUP BY ?i ?iLabel ?isFilm ?isEpisode`

/** Undefined when there's no answer: no connection, no such page, too slow, or too busy. */
const getJson = async <T>(url: string): Promise<T | undefined> => {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT) })
    return res.ok ? ((await res.json()) as T) : undefined
  } catch {
    return undefined
  }
}

/** What Wikidata says about a title. */
interface Item {
  name?: string
  year?: number
  isFilm: boolean
  isEpisode: boolean
  /** Name of the English Wikipedia article. */
  article?: string
}

/** Wikidata answered, and doesn't have the ID. */
const NOT_THERE = 'not there'
type Answer = Item | typeof NOT_THERE | undefined

type Row = Partial<Record<'iLabel' | 'isFilm' | 'isEpisode' | 'year' | 'article', { value: string }>>

const askQueryService = async (imdbId: string): Promise<Answer> => {
  const answer = await getJson<{ results: { bindings: Row[] } }>(`${QUERY_URL}?${new URLSearchParams({ query: queryFor(imdbId), format: 'json' })}`)
  if (!answer) return undefined
  const row = answer.results.bindings[0]
  if (!row) return NOT_THERE
  const name = row.iLabel?.value
  return {
    // Without an English name, it gives its own ID: "Q844607".
    name: name && !/^Q\d+$/.test(name) ? name : undefined,
    year: row.year ? Number(row.year.value) : undefined,
    isFilm: row.isFilm?.value === 'true',
    isEpisode: row.isEpisode?.value === 'true',
    article: row.article && decodeURIComponent(row.article.value.split('/wiki/')[1]),
  }
}

interface Entity {
  /** `mul` is one name for every language. */
  labels?: { en?: { value: string }; mul?: { value: string } }
  claims?: Record<string, { mainsnak: { datavalue?: { value: { id?: string; time?: string } } } }[]>
  sitelinks?: { enwiki?: { title: string } }
}

const askApi = <T>(params: Record<string, string>) => getJson<T>(`${API_URL}?${new URLSearchParams({ format: 'json', ...params })}`)

const getEntities = async (ids: string[], props: string) =>
  (await askApi<{ entities?: Record<string, Entity> }>({ action: 'wbgetentities', ids: ids.join('|'), props, languages: 'en|mul', sitefilter: 'enwiki' }))?.entities

const labelOf = (entity: Entity) => entity.labels?.en?.value ?? entity.labels?.mul?.value
const valuesOf = (entity: Entity, property: string) => (entity.claims?.[property] ?? []).flatMap((c) => c.mainsnak.datavalue?.value ?? [])

const askSiteApi = async (imdbId: string): Promise<Answer> => {
  const hits = await askApi<{ query?: { search: { title: string }[] } }>({ action: 'query', list: 'search', srsearch: `haswbstatement:P345=${imdbId}`, srlimit: '1' })
  if (!hits?.query) return undefined
  const id = hits.query.search[0]?.title
  if (!id) return NOT_THERE
  const entity = (await getEntities([id], 'labels|claims|sitelinks'))?.[id]
  if (!entity) return undefined
  // What it is (P31), by name: "film", "anime film", "television series", "television series episode".
  const kindIds = valuesOf(entity, 'P31').flatMap((v) => v.id ?? [])
  const kinds = kindIds.length ? await getEntities(kindIds, 'labels') : {}
  if (!kinds) return undefined
  const isKind = (word: RegExp) => Object.values(kinds).some((k) => word.test(labelOf(k) ?? ''))
  // Released (P577) or started (P580), written like "+1988-07-16T00:00:00Z".
  const years = ['P577', 'P580'].flatMap((p) => valuesOf(entity, p)).flatMap((v) => (v.time ? Number(v.time.slice(1, 5)) : []))
  return {
    name: labelOf(entity),
    year: years.length ? Math.min(...years) : undefined,
    isFilm: isKind(/\bfilm\b/i),
    isEpisode: isKind(/\bepisode\b/i),
    article: entity.sitelinks?.enwiki?.title,
  }
}

const readArticle = async (title: string) => {
  const page = await getJson<{ extract?: string; thumbnail?: { source: string } }>(
    `${WIKIPEDIA_URL}/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
  )
  return { overview: page?.extract, poster: page?.thumbnail?.source }
}

const lookUp = async (imdbId: string): Promise<ImdbTitle | undefined> => {
  const item = (await askQueryService(imdbId)) ?? (await askSiteApi(imdbId)) ?? (await askQueryService(imdbId))
  if (!item || item === NOT_THERE || !item.name) return undefined
  const { name, year, isFilm, isEpisode, article } = item
  const details = article ? await readArticle(article) : undefined
  return { source: { name, year, ...details }, type: isEpisode ? undefined : isFilm ? 'movie' : 'tv' }
}

const answers = new Map<string, Promise<ImdbTitle | undefined>>()

/** Asks once per ID until the app closes. One that found nothing is asked again next time. */
export const findImdbTitle = (id: string): Promise<ImdbTitle | undefined> => {
  const known = answers.get(id)
  if (known) return known
  const answer = lookUp(id)
  answers.set(id, answer)
  void answer.then((found) => {
    if (!found) answers.delete(id)
  })
  return answer
}
