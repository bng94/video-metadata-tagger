// Quick checks for the filename parser. Run with: npm run test:parser
import { parseFileName } from '../src/shared/parser.ts'

const cases: [string, string[], object][] = [
  ['The.Avengers.2012.1080p.BluRay.x264.mp4', [], { kind: 'movie', title: 'The Avengers', year: 2012 }],
  ['Doctor.Who.S01E01.mp4', [], { kind: 'tv', title: 'Doctor Who', season: 1, episode: 1 }],
  ['Doctor Who (2005) - S01E02 - The End of the World.mkv', [], { kind: 'tv', title: 'Doctor Who', year: 2005, season: 1, episode: 2 }],
  ['Strange Days at Blake Holsey High Season 1 Episode 05 Proper.mp4', [], { kind: 'tv', title: 'Strange Days at Blake Holsey High', season: 1, episode: 5 }],
  ['[SubsPlease] Shingeki no Kyojin - 01 [1080p].mkv', [], { kind: 'tv', title: 'Shingeki no Kyojin', episode: 1, isAbsolute: true }],
  ['Frieren - 28v2 (1080p) [ABCD1234].mkv', [], { kind: 'tv', title: 'Frieren', episode: 28, isAbsolute: true }],
  ['show.name.2x05.hdtv.avi', [], { kind: 'tv', title: 'show name', season: 2, episode: 5 }],
  ['E03.mp4', ['Season 2', 'Breaking Bad'], { kind: 'tv', title: 'Breaking Bad', season: 2, episode: 3 }],
  ['Episode 7.mp4', ['Season 01', 'The Office (2005)'], { kind: 'tv', title: 'The Office', year: 2005, season: 1, episode: 7 }],
  ['Blade Runner 2049 (2017) 2160p.mkv', [], { kind: 'movie', title: 'Blade Runner 2049', year: 2017 }],
  ['2001 A Space Odyssey 1968.avi', [], { kind: 'movie', title: '2001 A Space Odyssey', year: 1968 }],
  ['Inception.mp4', [], { kind: 'movie', title: 'Inception' }],
  // Show code glued to the episode code; title comes from the folder.
  ['MNTWS1E01DUB.mp4', ['Megaman NT Warrior', 'Megaman', 'TV Shows', 'MediaServer'], { kind: 'tv', title: 'Megaman NT Warrior', altTitle: 'MNTW', season: 1, episode: 1 }],
  ['MNTWS2E13DUB.mp4', ['Season 2', 'Megaman NT Warrior'], { kind: 'tv', title: 'Megaman NT Warrior', season: 2, episode: 13 }],
  ['BBS01E02.mkv', ['TV Shows'], { kind: 'tv', title: 'BB', season: 1, episode: 2 }],
  ['Doctor.Who.S01E01.mp4', ['Doctor Who (2005)', 'TV Shows'], { kind: 'tv', title: 'Doctor Who', season: 1, episode: 1, year: 2005 }],
  ['Some Show S03E04.mkv', ['Downloads'], { kind: 'tv', title: 'Some Show', season: 3, episode: 4 }],
  // Jellyfin-style library: season from "Season 14 - <label>", show and TMDB id from the folder above it.
  ['Power Rangers Mystic Force - S14E01 - Broken Spell.mp4', ['Season 14 - Power Rangers Mystic Force', 'Power Rangers (1993) [tmdbid-2328]', 'TV Shows'],
    { kind: 'tv', title: 'Power Rangers', year: 1993, altTitle: 'Power Rangers Mystic Force', season: 14, episode: 1, tmdbId: 2328 }],
  ['Episode 05.mp4', ['Season 14 - Power Rangers Mystic Force', 'Power Rangers (1993) [tmdbid-2328]', 'TV Shows'],
    { kind: 'tv', title: 'Power Rangers', season: 14, episode: 5, tmdbId: 2328 }],
  ['Mystic Force E05.mp4', ['Power Rangers Mystic Force Season 14', 'Power Rangers (1993) {tmdb-2328}', 'TV Shows'],
    { kind: 'tv', title: 'Power Rangers', season: 14, episode: 5, tmdbId: 2328 }],
  ['Spirited Away.mkv', ['Spirited Away (2001) [tmdbid-129]', 'Movies'], { kind: 'movie', title: 'Spirited Away', tmdbId: 129 }],
  // In a season folder the id is the show's, not a movie's.
  ['A Special.mp4', ['Season 00', 'Power Rangers (1993) [tmdbid-2328]'], { kind: 'movie', title: 'A Special', tmdbId: undefined }],
  // A title can start with a word that's usually a release tag, and a year isn't an episode number.
  ['Web Therapy S01E02.mkv', [], { kind: 'tv', title: 'Web Therapy', season: 1, episode: 2 }],
  ['Dual Survival S01E02.mkv', [], { kind: 'tv', title: 'Dual Survival', season: 1, episode: 2 }],
  ['Avatar - 2009.mkv', [], { episode: undefined }],
  ['One Piece - 1015.mkv', [], { kind: 'tv', title: 'One Piece', episode: 1015, isAbsolute: true }],
  // More than one episode in a file.
  ['Show - S01E01-E02.mkv', [], { episode: 1, isMultiEpisode: true }],
  ['Show.S01E01E02.mkv', [], { episode: 1, isMultiEpisode: true }],
  ['Show S01E01-02.mkv', [], { episode: 1, isMultiEpisode: true }],
  ['Show S01E01-720p.mkv', [], { episode: 1, isMultiEpisode: undefined }],
  ['Show - S01E01 - 100 Days.mkv', [], { episode: 1, isMultiEpisode: undefined }],
  // An episode number in brackets, a lettered part, and the title after the number.
  ['Supernatural - [2x01] - In my Time of Dying.mkv', ['Season 2', 'Supernatural'], { kind: 'tv', title: 'Supernatural', season: 2, episode: 1, episodeTitle: 'In my Time of Dying' }],
  ['[Group] Show [S02E03] [1080p].mkv', [], { kind: 'tv', title: 'Show', season: 2, episode: 3, episodeTitle: undefined }],
  ['Doctor Who (2005) - S07E10 - Hide.mp4', [], { episode: 10, partLetter: undefined, episodeTitle: 'Hide' }],
  ['Doctor Who (2005) - S07E05a.mp4', [], { episode: 5, partLetter: 'a', episodeTitle: undefined }],
  ['Doctor.Who.S01E01.720p.WEB-GRP.mp4', [], { episodeTitle: undefined }],
  ['Show - S01E02 - Pilot 1080p BluRay x264.mkv', [], { episodeTitle: 'Pilot' }],
  // Just a number at the start, inside a season folder.
  ['01 - Pilot.mp4', ['Season 1', 'Breaking Bad'], { kind: 'tv', title: 'Breaking Bad', season: 1, episode: 1, episodeTitle: 'Pilot' }],
  ['01.mp4', ['Season 2', 'Breaking Bad'], { kind: 'tv', title: 'Breaking Bad', season: 2, episode: 1 }],
  ['12. Fly.mkv', ['Season 3', 'Breaking Bad'], { kind: 'tv', title: 'Breaking Bad', season: 3, episode: 12 }],
  ['03 Bit by a Dead Bee.mkv', ['Season 2', 'Breaking Bad'], { kind: 'tv', season: 2, episode: 3 }],
  ['24 - Day 1.mkv', ['Season 1', '24'], { episode: undefined }],
  ['24 S01E02.mp4', ['Season 1', '24'], { kind: 'tv', title: '24', season: 1, episode: 2 }],
  ['100 Days.mkv', ['Season 1', 'Some Show'], { episode: undefined }],
  ['300.mp4', ['Movies'], { kind: 'movie', title: '300', episode: undefined }],
  ['01 - Pilot.mp4', ['Breaking Bad'], { episode: undefined }],
  // No id on the folder: nothing invented.
  ['Doctor.Who.S01E01.mp4', ['Season 1', 'Doctor Who (2005)'], { kind: 'tv', title: 'Doctor Who', year: 2005, season: 1, tmdbId: undefined }],
]

let failed = 0
for (const [name, folders, expected] of cases) {
  const got = parseFileName(name, folders) as Record<string, unknown>
  const bad = Object.entries(expected).filter(([k, v]) => got[k] !== v)
  if (bad.length) {
    failed++
    console.log(`FAIL ${name}\n  expected ${JSON.stringify(expected)}\n  got      ${JSON.stringify(got)}`)
  } else {
    console.log(`ok   ${name}`)
  }
}
console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
