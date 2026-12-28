// Checks what a scan leaves alone: extras, samples and disc copies. Run with: npm test
import { folderSkipper, isExtraVideo } from '../src/shared/leftAlone.ts'

const skips = (dir: string, folder: string, contents: string[] = []) => folderSkipper(dir, [...contents, folder])(folder)

const checks: [what: string, got: boolean, want: boolean][] = [
  // Extras by the end of their name.
  ...['trailer.mp4', 'Sample.mkv', 'Akira (1988)-trailer.mp4', 'Akira.trailer.mp4', 'Akira_sample.mkv', 'Akira trailer.mp4', 'Akira (1988)-behindthescenes.mkv', 'Akira-deletedscene.mkv', 'Akira-Short.mp4', 'Severance S01E01-trailer.mp4'].map((n): [string, boolean, boolean] => [n, isExtraVideo(n), true]),
  ...['Akira (1988).mkv', 'Trailer Park Boys S01E01.mkv', 'The Big Short (2015).mkv', 'Akira - Extra.mkv', 'Severance - S01E05 - The Trailer.mkv', 'The Other.mkv', 'Free Samples (2012).mkv'].map((n): [string, boolean, boolean] => [n, isExtraVideo(n), false]),
  // Extras folders only mean that inside a show, season or movie.
  ['in a movie folder', skips('T:\\Movies\\Akira (1988)', 'trailers'), true],
  ['in a movie folder without a year', skips('T:\\Movies\\Akira', 'Shorts', ['Akira.mkv']), true],
  ['in a folder with an ID', skips('T:\\Movies\\Akira [tmdbid-149]', 'Other'), true],
  ['in a season folder', skips('T:\\TV\\Severance\\Season 1', 'Deleted Scenes'), true],
  ['in a show folder', skips('T:\\TV\\Severance', 'Extras', ['Season 1']), true],
  ['next to a disc', skips('T:\\Movies\\Akira', 'Featurettes', ['BDMV']), true],
  ['in a library', skips('T:\\Movies', 'Shorts', ['loose.mkv']), false],
  ['in Downloads', skips('T:\\Downloads', 'Other', ['loose.mkv']), false],
  ['at the top of a drive', skips('T:\\', 'Clips', ['loose.mkv']), false],
  ['at the top of a share', skips('\\\\nas\\Films', 'Shorts', ['loose.mkv']), false],
  ['in a folder of folders', skips('T:\\My stuff', 'Shorts', ['Cartoons']), false],
  ['an ordinary folder', skips('T:\\Movies\\Akira (1988)', 'Bonus'), false],
  // Discs, wherever they are.
  ['a Blu-ray', skips('T:\\Movies', 'BDMV'), true],
  ['a DVD', skips('T:\\Movies\\Tokyo Godfathers (2003)', 'VIDEO_TS'), true],
]

const failed = checks.filter(([, got, want]) => got !== want)
for (const [what, got, want] of failed) console.error(`FAIL: ${what}: got ${got}, want ${want}`)
console.log(`${checks.length - failed.length} of ${checks.length} passed`)
if (failed.length) process.exit(1)
