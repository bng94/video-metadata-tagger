// Checks for the ID and link recogniser. Run with: npm run test:idquery
import { parseIdQuery, parseTitleQuery } from '../src/shared/idquery.ts'

const cases: [string, unknown][] = [
  ['tt0106064', { kind: 'imdb', id: 'tt0106064' }],
  ['https://www.imdb.com/title/tt0106064/?ref_=nv_sr_srsg_0', { kind: 'imdb', id: 'tt0106064' }],
  ['https://m.imdb.com/title/TT10872600/episodes', { kind: 'imdb', id: 'tt10872600' }],
  ['https://www.themoviedb.org/tv/3986-power-rangers?language=en-US', { kind: 'tmdb', id: 3986, type: 'tv', slug: 'power-rangers' }],
  ['https://www.themoviedb.org/movie/24428-the-avengers', { kind: 'tmdb', id: 24428, type: 'movie', slug: 'the-avengers' }],
  ['tmdb:3986', { kind: 'tmdb', id: 3986 }],
  ['TVDB 76166', { kind: 'tvdb', id: '76166' }],
  // A TMDB link or its path points at a show, a season or one episode.
  ['https://www.themoviedb.org/tv/57243-doctor-who/season/0/episode/44', { kind: 'tmdb', id: 57243, type: 'tv', slug: 'doctor-who', season: 0, episode: 44 }],
  ['https://www.themoviedb.org/tv/57243-doctor-who/season/2?language=en-US', { kind: 'tmdb', id: 57243, type: 'tv', slug: 'doctor-who', season: 2 }],
  ['57243-doctor-who', { kind: 'tmdb', id: 57243, slug: 'doctor-who' }],
  ['57243-doctor-who/season/0/episode/44', { kind: 'tmdb', id: 57243, type: 'tv', slug: 'doctor-who', season: 0, episode: 44 }],
  ['tv/57243', { kind: 'tmdb', id: 57243, type: 'tv' }],
  ['57243/season/0/episode/44', { kind: 'tmdb', id: 57243, type: 'tv', season: 0, episode: 44 }],
  // Titles that are numbers stay title searches.
  ['1917', undefined],
  ['24', undefined],
  ['9-1-1', undefined],
  ['The 4400', undefined],
  ['Power Rangers', undefined],
  ['Blade Runner 2049', undefined],
]

let failed = 0
for (const [input, expected] of cases) {
  const got = parseIdQuery(input)
  const ok = JSON.stringify(got) === JSON.stringify(expected)
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${input}${ok ? '' : `\n  expected ${JSON.stringify(expected)}\n  got      ${JSON.stringify(got)}`}`)
}
// Titles with a year or episode typed into the search box.
const titleCases: [string, unknown][] = [
  ['doctor who 2005 s00e44', { title: 'doctor who', year: 2005, season: 0, episode: 44 }],
  ['Doctor Who (2005) S00E44', { title: 'Doctor Who', year: 2005, season: 0, episode: 44 }],
  ['doctor who s00e44', { title: 'doctor who', season: 0, episode: 44 }],
  ['Doctor Who - S06E00 - A Christmas Carol', { title: 'Doctor Who', season: 6, episode: 0 }],
  ['doctor who 6x05', { title: 'doctor who', season: 6, episode: 5 }],
  ['doctor who season 0 episode 44', { title: 'doctor who', season: 0, episode: 44 }],
  ['doctor who 2005', { title: 'doctor who', year: 2005 }],
  ['S00E44 doctor who', { title: 'doctor who', season: 0, episode: 44 }],
  ['Blade Runner 2049', { title: 'Blade Runner', year: 2049 }],
  ['1917', { title: '1917' }],
  ['Doctor Who', { title: 'Doctor Who' }],
  // Keywords split the name from the season and episode.
  ['doctor who 2005 special last christmas', { title: 'doctor who', year: 2005, season: 0, episodeTitle: 'last christmas' }],
  ['doctor who special last christmas', { title: 'doctor who', season: 0, episodeTitle: 'last christmas' }],
  ['Doctor Who (2005) Specials - Last Christmas', { title: 'Doctor Who', year: 2005, season: 0, episodeTitle: 'Last Christmas' }],
  ['doctor who specials', { title: 'doctor who', season: 0 }],
  ['lost season 2 episode 5', { title: 'lost', season: 2, episode: 5 }],
  ['doctor who series 5 the eleventh hour', { title: 'doctor who', season: 5, episodeTitle: 'the eleventh hour' }],
  ['doctor who episode the snowmen', { title: 'doctor who', episodeTitle: 'the snowmen' }],
  ['the office ep 3', { title: 'the office', episode: 3 }],
  // Words that only look like keywords stay part of the title.
  ['Special Ops: Lioness', { title: 'Special Ops: Lioness' }],
  ['A Series of Unfortunate Events', { title: 'A Series of Unfortunate Events' }],
  ['Episodes', { title: 'Episodes' }],
  ['The Special', { title: 'The Special' }],
  ['My Last Episode', { title: 'My Last Episode' }],
  ['doctor who last christmas', { title: 'doctor who last christmas' }],
]
for (const [input, expected] of titleCases) {
  const got = parseTitleQuery(input)
  const ok = JSON.stringify(got) === JSON.stringify(expected)
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${input}${ok ? '' : `\n  expected ${JSON.stringify(expected)}\n  got      ${JSON.stringify(got)}`}`)
}

console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
