// Checks for filename styles and dub/sub detection. Run with: npm test
import { buildFromPattern, buildName, cleanEpisodeTitle, detectVersion, PATTERN_PRESETS, splitExt, stylesFor, withExt, type Naming, friendlyEpisodeTitle, partNumberOf, withoutPartLabel } from '../src/shared/naming.ts'

const ep: Naming = { kind: 'tv', base: 'MegaMan NT Warrior (2002)', code: 'S01E01', episodeTitle: 'Jack In! MegaMan!' }
const noTitle: Naming = { kind: 'tv', base: 'Some Show (2010)', code: 'S02E03' }
const colon: Naming = { kind: 'tv', base: 'Attack on Titan (2013)', code: 'S01E01', episodeTitle: 'To You, in 2000 Years: The Fall of Shiganshina (1)' }
const movie: Naming = { kind: 'movie', base: 'Spirited Away (2001)' }

const pr: Naming = { kind: 'tv', base: 'Power Rangers (1993)', code: 'S14E05', episodeTitle: 'Whispering Voices' }
const T = '{series} ({year}) - S{season:00}E{episode:00} - {title}'
const mf: Naming = { kind: 'tv', base: 'Power Rangers (1993)', code: 'S14E01', episodeTitle: 'Broken Spell', seasonTitle: 'Mystic Force' }
const S = '{series} {season_title} - S{season:00}E{episode:00} - {title}'

const preset = (label: string) => PATTERN_PRESETS.find((p) => p.label === label)!.pattern

const cases: [string, string][] = [
  // The dub and sub patterns give the same names as those styles.
  [buildFromPattern(ep, preset('English dub')), buildName(ep, 'dub')],
  [buildFromPattern(ep, preset('English sub')), buildName(ep, 'sub')],
  [buildFromPattern(noTitle, preset('English dub')), buildName(noTitle, 'dub')],
  [buildFromPattern(movie, preset('English sub')), buildName(movie, 'sub')],
  [buildFromPattern(pr, T), 'Power Rangers (1993) - S14E05 - Whispering Voices'],
  [buildFromPattern(pr, '{series} {year} S{season:00}E{episode:00}'), 'Power Rangers 1993 S14E05'],
  [buildFromPattern(pr, '{series} - {season}x{episode:000}'), 'Power Rangers - 14x005'],
  [buildFromPattern(noTitle, T), 'Some Show (2010) - S02E03'],
  [buildFromPattern(movie, T), 'Spirited Away (2001)'],
  [buildFromPattern({ kind: 'tv', base: 'No Year Show', code: 'S01E02' }, T), 'No Year Show - S01E02'],
  [buildFromPattern(colon, T), 'Attack on Titan (2013) - S01E01 - To You, in 2000 Years - The Fall of Shiganshina'],
  [buildFromPattern(pr, '{series} {unknown}'), 'Power Rangers {unknown}'],
  [buildFromPattern(mf, S), 'Power Rangers Mystic Force - S14E01 - Broken Spell'],
  [buildFromPattern(pr, S), 'Power Rangers - S14E05 - Whispering Voices'],
  [buildName(mf, 'season'), 'Power Rangers Mystic Force - S14E01 - Broken Spell'],
  [stylesFor(mf).join(), 'basic,title,season'],
  [stylesFor(pr).join(), 'basic,title'],
  [buildName(ep, 'basic'), 'MegaMan NT Warrior (2002) - S01E01'],
  [buildName(ep, 'title'), 'MegaMan NT Warrior (2002) - S01E01 - Jack In! MegaMan!'],
  [buildName(ep, 'dub'), 'MegaMan NT Warrior (2002) - S01E01 - Jack In! MegaMan! [English Dub]'],
  [buildName(ep, 'sub'), 'MegaMan NT Warrior (2002) - S01E01 - Jack In! MegaMan! [English Sub]'],
  [buildName(noTitle, 'dub'), 'Some Show (2010) - S02E03 [English Dub]'],
  [buildName(colon, 'title'), 'Attack on Titan (2013) - S01E01 - To You, in 2000 Years - The Fall of Shiganshina (1)'],
  [buildName(movie, 'basic'), 'Spirited Away (2001)'],
  [buildName(movie, 'sub'), 'Spirited Away (2001) [English Sub]'],
  [String(detectVersion('MNTWS1E01DUB.mp4')), 'dub'],
  [String(detectVersion('MNTWS1E26sub.mp4')), 'sub'],
  [String(detectVersion('Show - 01 (Dubbed).mkv')), 'dub'],
  [String(detectVersion('[SubsPlease] Frieren - 01 [1080p].mkv')), 'undefined'],
  [String(detectVersion('Submarine.2010.mkv')), 'undefined'],
  [cleanEpisodeTitle('Bad Wolf (1)'), 'Bad Wolf'],
  [cleanEpisodeTitle('The Parting of the Ways (2)'), 'The Parting of the Ways'],
  [cleanEpisodeTitle('1984'), '1984'],
  [cleanEpisodeTitle('Rose'), 'Rose'],
  [stylesFor({ kind: 'tv', base: 'Doctor Who (2005)', code: 'S01E01' }, 'Doctor Who Series 1 Episode 01.mp4').join(), 'basic,title'],
  [stylesFor({ kind: 'tv', base: 'MegaMan NT Warrior (2002)', code: 'S01E01', isForeign: true }).join(), 'basic,title,dub,sub'],
  [stylesFor({ kind: 'tv', base: 'Some Show', code: 'S01E01' }, 'Some Show 01 DUB.mp4').join(), 'basic,title,dub,sub'],
  [stylesFor({ kind: 'movie', base: 'The Avengers (2012)' }).join(), 'basic'],
  // The extension is added back on rename, and not doubled if typed in.
  [withExt('MegaMan NT Warrior (2002) - S01E01', '.mp4'), 'MegaMan NT Warrior (2002) - S01E01.mp4'],
  [withExt('Hand edited.MP4 ', '.mp4'), 'Hand edited.MP4'],
  [withExt('Dr. Who', '.mkv'), 'Dr. Who.mkv'],
  [JSON.stringify(splitExt('The.Avengers.2012.mkv')), '{"base":"The.Avengers.2012","ext":".mkv"}'],
  // Two-parters: same-named parts become "Part N"; a part with its own title just loses the marker.
  [friendlyEpisodeTitle('Broken Spell (1)', ['Broken Spell (1)', 'Broken Spell (2)', 'Code Busters']), 'Broken Spell Part 1'],
  [friendlyEpisodeTitle('Broken Spell (2)', ['Broken Spell (1)', 'Broken Spell (2)']), 'Broken Spell Part 2'],
  [friendlyEpisodeTitle('Mystic Fate (1)', ['Mystic Fate (1)', 'The End']), 'Mystic Fate'],
  [friendlyEpisodeTitle('Code Busters', ['Code Busters']), 'Code Busters'],
  [friendlyEpisodeTitle('1984', ['1984']), '1984'],
  [String(partNumberOf('Broken Spell (2)')), '2'],
  [String(partNumberOf('Rose')), 'undefined'],
  [withoutPartLabel('Broken Spell Part 2'), 'Broken Spell'],
  [withoutPartLabel('Broken Spell (Part 2)'), 'Broken Spell'],
  [friendlyEpisodeTitle('Dark Wish (2)', ['Dark Wish (1)', 'Dark Wish (2)', 'Dark Wish (3)']), 'Dark Wish Part 2'],
]

let failed = 0
for (const [got, want] of cases) {
  const ok = got === want
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${want}${ok ? '' : `\n  got ${got}`}`)
}
console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
