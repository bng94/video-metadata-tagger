// Checks reading saved defaults and listing what changed. Run with: npm test
import { defaultChanges, FIRST_DEFAULTS, readDefaults, showModeOf, showPatternOf, type Defaults } from '../src/shared/defaults.ts'

const text = (d: Partial<Defaults>) => JSON.stringify(d)
const changes = (d: Partial<Defaults>, from: Partial<Defaults> = {}) =>
  defaultChanges({ ...FIRST_DEFAULTS, ...from }, { ...FIRST_DEFAULTS, ...d }).map((c) => `${c.name}: ${c.from} > ${c.to}`).join(' | ')

const checks: [got: string, want: string][] = [
  // Nothing saved, or nothing readable: as the app worked before.
  [text(readDefaults({})), text(FIRST_DEFAULTS)],
  [text(readDefaults({ defaults: 'not json' })), text(FIRST_DEFAULTS)],
  [text(readDefaults({ defaults: 'null' })), text(FIRST_DEFAULTS)],
  [text(readDefaults({ defaults: '{"isMoving":"yes","pattern":3}' })), text(FIRST_DEFAULTS)],
  // Settings from before Defaults carry over.
  [String(readDefaults({ organizeFolders: 'true' }).isMoving), 'true'],
  [readDefaults({ folderNaming: '{"showPattern":"{series} ({year})"}' }).showPattern, '{series} ({year})'],
  [readDefaults({ folderNaming: '{"showPattern":"My {series} - {id}"}' }).showPattern, '{series} {id}'],
  // Once defaults are saved, the old ones no longer count.
  [String(readDefaults({ defaults: '{"isMoving":false}', organizeFolders: 'true' }).isMoving), 'false'],
  // What's saved comes back the same.
  [text(readDefaults({ defaults: text({ ...FIRST_DEFAULTS, hasSeasonTitle: true, isRenaming: false, pattern: '{series}', hasNfo: true }) })), text({ ...FIRST_DEFAULTS, hasSeasonTitle: true, isRenaming: false, pattern: '{series}', hasNfo: true })],
  // Fields to write is no longer a default. One saved earlier is ignored.
  [text(readDefaults({ defaults: '{"fields":["title"],"hasNfo":true}' })), text({ ...FIRST_DEFAULTS, hasNfo: true })],
  // Show folder choices
  [(['name', 'year', 'id', 'both'] as const).map((m) => showModeOf(showPatternOf(m))).join(), 'name,year,id,both'],
  // What changed
  [changes({}), ''],
  [changes({ hasSeasonTitle: true }), 'Season folder name: Number > Number + title'],
  [changes({ isMoving: true, hasNfo: true }), "Videos in the wrong folder: Leave them > Move them | .nfo file: Don't write > Write"],
  [changes({ pattern: '{series}' }), 'Filename pattern: Automatic > {series}'],
  [changes({ pattern: '  ' }), ''],
  [changes({ isLeavingSpecials: true }), 'Specials: Season 00 > Let me decide'],
  [String(readDefaults({ defaults: '{"isLeavingSpecials":true}' }).isLeavingSpecials), 'true'],
  // Saved before there was a Specials setting.
  [String(readDefaults({ defaults: '{"isMoving":true}' }).isLeavingSpecials), 'false'],
]

let failed = 0
for (const [got, want] of checks) {
  if (got === want) continue
  failed++
  console.error(`FAIL: got ${got}\n     want ${want}`)
}
console.log(`${checks.length - failed} of ${checks.length} passed`)
if (failed) process.exit(1)
