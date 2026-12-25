// Checks which season a special stays with. Run with: npm test
import { inPlace, seasonFolderName, type MoveTarget } from '../src/shared/library.ts'
import { specialHome } from '../src/shared/specials.ts'

const show = { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328 } as const
const ep = (season: number, more: Partial<MoveTarget> = {}): MoveTarget => ({ ...show, season, ...more })
const home = (dir: string, episodes: MoveTarget[] = []) => {
  const h = specialHome({ dir, episodes })
  return h ? seasonFolderName(h) : String(h)
}

const checks: [got: string, want: string][] = [
  // In a season folder: that season, written the way the folder is.
  [home('T:\\Power Rangers (1993)\\Season 04'), 'Season 04'],
  [home('T:\\Power Rangers (1993)\\Season 4 - Zeo'), 'Season 4 - Zeo'],
  // The episodes' folder name wins, so a new label reaches the special too.
  [home('T:\\Power Rangers (1993)\\Season 4', [ep(4, { seasonLabel: 'Zeo' })]), 'Season 4 - Zeo'],
  // An episode of another season kept there doesn't change it.
  [home('T:\\Power Rangers (1993)\\Season 4', [ep(5), ep(4)]), 'Season 4'],
  // Any other folder: the season its episodes share.
  [home('T:\\Power Rangers Zeo', [ep(4), ep(4)]), 'Season 4'],
  [home('T:\\Power Rangers', [ep(4), ep(5)]), 'null'],
  [home('T:\\Power Rangers', [ep(Number.NaN)]), 'null'],
  [home('T:\\Power Rangers Extras'), 'null'],
  // Already with the specials.
  [home('T:\\Power Rangers (1993)\\Season 00'), 'undefined'],
  [home('T:\\Power Rangers (1993)\\Specials', [ep(4)]), 'undefined'],
  // Left where it is, it counts as in place, so the folder has nothing to move.
  [String(inPlace('T:\\Power Rangers (1993)\\Season 04\\a.mp4', { ...show, ...specialHome({ dir: 'T:\\Power Rangers (1993)\\Season 04', episodes: [] }) })), 'true'],
]

let failed = 0
for (const [got, want] of checks) {
  if (got === want) continue
  failed++
  console.error(`FAIL: got ${got}\n     want ${want}`)
}
console.log(`${checks.length - failed} of ${checks.length} passed`)
if (failed) process.exit(1)
