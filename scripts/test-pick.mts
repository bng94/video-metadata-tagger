// Checks which search result a file is matched to, and that a doubtful one is never sure. Run with: npm test
import { betterPick, choose, fromAnime, hasTitle, isSavedForOtherYear, shouldTryAlt, shouldTryAnime, titleDoubt, type SearchPick } from '../src/shared/pick.ts'

interface Show {
  name: string
  date: string
  popularity: number
}
const show = (name: string, year: number, popularity = 1): Show => ({ name, date: `${year}-01-01`, popularity })
const pickShow = (results: Show[], wanted: string, year?: number) =>
  choose({ results, wanted, year, names: (r) => [r.name], date: (r) => r.date, label: 'show' })
const brief = (p: SearchPick<Show>) => `${p.confidence} ${p.result ? `${p.result.name} ${p.result.date.slice(0, 4)}` : '-'}`

const sherlocks = [show('Sherlock', 1954), show('Sherlock', 2010, 90)]
const sherlock = pickShow(sherlocks, 'Sherlock')
const monster = pickShow([show('Monster', 2004, 50), show('Monster', 2022, 40)], 'Monster')
const nothing = pickShow([], 'Zxqv Unknown')
const x = pickShow([show('X', 2001)], 'X')
const mystic = pickShow([show('Power Rangers', 1993)], 'Power Rangers')

const series7 = [
  { number: 9, title: 'Hide' },
  { number: 10, title: 'Journey to the Centre of the TARDIS' },
  { number: 11, title: 'The Crimson Horror' },
]
const doubt = (fileTitle: string, episode: number) => JSON.stringify(titleDoubt({ fileTitle, episode, episodes: series7 }))

const cases: [string, unknown, unknown][] = [
  ['only show with the name', brief(pickShow([show('House', 2004), show('House of Cards', 2013)], 'House')), 'high House 2004'],
  ['several with the name: most popular, unsure', brief(sherlock), 'check Sherlock 2010'],
  ['the year decides between them', brief(pickShow(sherlocks, 'Sherlock', 1954)), 'high Sherlock 1954'],
  ['another year: unsure', brief(pickShow([show('Ghosts', 2021)], 'Ghosts', 2005)), 'check Ghosts 2021'],
  ['a year off is fine', brief(pickShow([show('Ghosts', 2021)], 'Ghosts', 2020)), 'high Ghosts 2021'],
  ['similar name: unsure', brief(pickShow([show('Doctor Strange', 2016)], 'Doctor Who')), 'check Doctor Strange 2016'],
  ['nothing found', brief(nothing), 'none -'],
  ['punctuation in a name', hasTitle([undefined, 'Pokémon!'], 'pokemon'), true],

  ['saved match for the same name, other year', isSavedForOtherYear({ savedName: 'Doctor Who (2005)', title: 'doctor who', year: 1963 }), true],
  ['saved match for that year', isSavedForOtherYear({ savedName: 'Doctor Who (2005)', title: 'Doctor Who', year: 2005 }), false],
  ['saved match, no year in the filename', isSavedForOtherYear({ savedName: 'Doctor Who (2005)', title: 'Doctor Who' }), false],
  ['saved under another name on purpose', isSavedForOtherYear({ savedName: 'Power Rangers (1993)', title: 'Power Rangers Mystic Force', year: 2006 }), false],

  ['title and number agree', doubt('Hide!', 9), undefined],
  ['title of the episode before', doubt('Hide', 10), '{"other":9}'],
  ['another title that shares words', doubt('Journey to the Centre of the Tardis', 11), '{"other":10}'],
  ['title no episode has', doubt('Prologue', 9), '{}'],
  ['part of the title', doubt('Journey to the Centre', 10), undefined],

  ['exact names are not swapped for an anime', shouldTryAnime(sherlock, true), false],
  ['no exact name: ask AniList', shouldTryAnime(nothing, false), true],
  ['anime that goes by the name', fromAnime(mystic, 'Attack on Titan', true).confidence, 'high'],
  ['anime with only a similar name: unsure', fromAnime(mystic, 'Sherlock Hound', false).confidence, 'check'],
  ['anime with no match stays none', fromAnime(nothing, 'Sherlock Hound', false).confidence, 'none'],

  ['unrelated folder never replaces an exact name', shouldTryAlt(monster, { title: 'Monster', altTitle: 'x', isNamed: true }), false],
  ['unrelated folder is tried when nothing has the name', shouldTryAlt(nothing, { title: 'Zxqv Unknown', altTitle: 'x', isNamed: false }), true],
  ['sure already: no second search', shouldTryAlt(mystic, { title: 'Power Rangers', altTitle: 'Power Rangers', isNamed: true }), false],
  ['match by an unrelated folder: unsure', brief(betterPick(nothing, x, { title: 'Zxqv Unknown', altTitle: 'x' })), 'check X 2001'],
  ['match by a related folder: sure', brief(betterPick(nothing, mystic, { title: 'Power Rangers Mystic', altTitle: 'Power Rangers' })), 'high Power Rangers 1993'],
  ['a pick that is no surer is ignored', brief(betterPick(sherlock, monster, { title: 'Sherlock', altTitle: 'Sherlock Monster' })), 'check Sherlock 2010'],
]

let failed = 0
for (const [label, got, want] of cases) {
  const isOk = got === want
  if (!isOk) failed++
  console.log(`${isOk ? 'ok  ' : 'FAIL'} ${label}${isOk ? '' : `\n     got  ${got}\n     want ${want}`}`)
}
console.log(failed ? `\n${failed} failed` : '\npick: all passed')
if (failed) process.exit(1)
