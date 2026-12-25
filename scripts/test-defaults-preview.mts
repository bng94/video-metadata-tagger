// Checks the example folders on Settings > Defaults. Run with: npm test
import { FIRST_DEFAULTS, showPatternOf, type Defaults } from '../src/shared/defaults.ts'
import { defaultsPreview } from '../src/shared/defaultsPreview.ts'

/** Both trees on one line each; what a choice added is in <>. */
const draw = (d: Partial<Defaults>) =>
  defaultsPreview({ ...FIRST_DEFAULTS, isRenaming: false, showPattern: showPatternOf('name'), ...d }).map(
    ({ title, lines }) => `${title}: ${lines.map((l) => `${'-'.repeat(l.depth)}${l.text}${l.added ? `<${l.added}>` : ''}`).join(' | ')}`,
  )

const stay = 'After applying: Series Name A | -Episode 1.mkv | -Some Special.mkv'
const now = 'Now, for example: Series Name A | -Episode 1.mkv | -Some Special.mkv'
const checks: [got: string, want: string][] = [
  [draw({})[0], stay],
  [draw({})[1], 'If you pick Move for the folder: Series Name A | -<Season 00> | --Some Special.mkv | -Season 1 | --Episode 1.mkv'],
  // What's there now never shows a new name.
  [draw({ isMoving: true, isRenaming: true, hasNfo: true })[0], now],
  [draw({ isMoving: true, showPattern: showPatternOf('both') })[1], 'After applying: Series Name A< (2010) [tmdbid-12345]> | -<Season 00> | --Some Special.mkv | -Season 1 | --Episode 1.mkv'],
  [draw({ isMoving: true, hasSeasonTitle: true, isLeavingSpecials: true })[1], 'After applying: Series Name A | -Season 1< - Season Title> | --Episode 1.mkv | --Some Special.mkv'],
  [draw({ isRenaming: true })[0], 'After applying: Series Name A | -<Series Name A (2010) - S01E01.mkv> | -<Series Name A (2010) - S00E01.mkv>'],
  [draw({ isRenaming: true, pattern: '{series} - {title}' })[0], 'After applying: Series Name A | -<Series Name A - Episode Title.mkv> | -<Series Name A - Some Special.mkv>'],
  [draw({ hasNfo: true })[0], 'After applying: Series Name A | -Episode 1.mkv | -<Episode 1.nfo> | -Some Special.mkv | -<Some Special.nfo>'],
]

let failed = 0
for (const [got, want] of checks) {
  if (got === want) continue
  failed++
  console.error(`FAIL: got ${got}\n     want ${want}`)
}
console.log(`${checks.length - failed} of ${checks.length} passed`)
if (failed) process.exit(1)
