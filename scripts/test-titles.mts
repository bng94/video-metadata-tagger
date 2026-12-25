// Checks how titles are compared. Run with: npm test
import { parseTitleQuery } from '../src/shared/idquery.ts'
import { plainTitle, titleOverlap } from '../src/shared/titles.ts'

const isSame = (a: string, b: string) => plainTitle(a) === plainTitle(b)

const cases: [string, unknown, unknown][] = [
  ['accents and punctuation', plainTitle('Pokémon: The Movie!'), 'pokemon the movie'],
  ['ampersand', isSame('Rock & Roll', 'rock and roll'), true],
  ['apostrophe left out', isSame('Greys Anatomy', "Grey's Anatomy"), true],
  ['curly apostrophe', isSame('Marvels Daredevil', 'Marvel’s Daredevil'), true],
  ['space for an apostrophe', isSame('Marvel s Daredevil', "Marvel's Daredevil"), true],
  ['different Japanese titles', isSame('進撃の巨人', '鬼滅の刃'), false],
  ['same Japanese title', isSame('進撃の巨人', '進撃の巨人 '), true],
  ['voiced kana differ', isSame('かき', 'がぎ'), false],
  ['Cyrillic', isSame('Брат', 'БРАТ'), true],
  ['symbols only', isSame('$', '#'), false],
  // The search box reads a season after a name in any alphabet, but "the special" isn't a name.
  ['Japanese name with a season', JSON.stringify(parseTitleQuery('進撃の巨人 season 2')), '{"title":"進撃の巨人","season":2}'],
  ['Cyrillic name with a season', parseTitleQuery('Брат season 2').season, 2],
  ['filler word alone', parseTitleQuery('the special').season, undefined],
  ['no overlap in Japanese', titleOverlap('進撃の巨人', '鬼滅の刃'), 0],
  ['some overlap', titleOverlap('Doctor Who', 'Doctor Strange'), 0.5],
]

let failed = 0
for (const [label, got, want] of cases) {
  const isOk = got === want
  if (!isOk) failed++
  console.log(`${isOk ? 'ok  ' : 'FAIL'} ${label}${isOk ? '' : `\n     got  ${got}\n     want ${want}`}`)
}
console.log(failed ? `\n${failed} failed` : '\ntitles: all passed')
if (failed) process.exit(1)
