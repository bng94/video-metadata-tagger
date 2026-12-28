// Checks that a movie's version, part and 3D format are read and kept in its new name. Run with: npm test
import { versionNames, type VersionFile } from '../src/shared/movieNames.ts'
import { buildFromPattern, buildName, DEFAULT_PATTERN, type Naming } from '../src/shared/naming.ts'
import { parseFileName } from '../src/shared/parser.ts'

const read = (name: string) => {
  const { kind, title, year, version, split } = parseFileName(name, ['Movies'])
  return [kind, title, year, version, split].map((x) => x ?? '').join('|')
}

const akira: Naming = { kind: 'movie', base: 'Akira (1988)' }
const FOLDER = 'Akira (1988) [tmdbid-149]'
const files = (list: Partial<VersionFile>[]) => {
  const names = versionNames(list.map((f, i) => ({ path: String(i), id: 149, folder: FOLDER, naming: akira, style: 'basic', ...f })))
  return list.map((_, i) => names.get(String(i)) ?? '(kept)').join(' / ')
}

const checks: [got: string, want: string][] = [
  // Versions.
  [read('Akira (1988) - 1080p.mkv'), 'movie|Akira|1988|1080p|'],
  [read('Akira (1988) - Directors Cut.mkv'), 'movie|Akira|1988|Directors Cut|'],
  [read('Akira (1988) [tmdbid-149] - 2160p.mkv'), 'movie|Akira|1988|2160p|'],
  [read('Akira (1988) [2160p].mkv'), 'movie|Akira|1988|2160p|'],
  [read('Akira (1988).1080p.mkv'), 'movie|Akira|1988|1080p|'],
  [read('Akira - Directors Cut.mkv'), 'movie|Akira||Directors Cut|'],
  [read('Akira (1988) - 2019 Remaster.mkv'), 'movie|Akira|1988|2019 Remaster|'],
  // Not versions: a release group, a subtitle, a year in the title, and the app's own dub tag.
  [read('Akira (1988) [GROUP].mkv'), 'movie|Akira|1988||'],
  [read('Akira.1988.1080p.BluRay.x264-GROUP.mkv'), 'movie|Akira|1988||'],
  [read('Millennium - Actress.mkv'), 'movie|Millennium - Actress|||'],
  [read('2001 - A Space Odyssey (1968).mkv'), 'movie|2001 - A Space Odyssey|1968||'],
  [read('Blade Runner 2049 - Final Cut (2017).mkv'), 'movie|Blade Runner 2049 - Final Cut|2017||'],
  [read('Akira (1988) - English Dub.mkv'), 'movie|Akira|1988||'],
  [read('Akira (1988) - 1080p [English Dub].mkv'), 'movie|Akira|1988|1080p|'],
  // Parts.
  [read('Paprika (2006) cd1.avi'), 'movie|Paprika|2006||cd1'],
  [read('Paprika (2006)-CD2.avi'), 'movie|Paprika|2006||cd2'],
  [read('Paprika.disc.b.avi'), 'movie|Paprika|||discb'],
  [read('Paprika (2006) - part 2.avi'), 'movie|Paprika|2006||part2'],
  [read('Paprika (2006) - 1080p-cd1.avi'), 'movie|Paprika|2006|1080p|cd1'],
  // Not parts: sequels, and kinds of discs.
  [read('Kill Bill Part 2.mkv'), 'movie|Kill Bill Part 2|||'],
  [read('Paprika.2006.DVD9.mkv'), 'movie|Paprika|2006||'],
  // 3D.
  [read('Perfect Blue 3D HSBS.mkv'), 'movie|Perfect Blue||3D HSBS|'],
  [read('Perfect Blue (1997).3d.ftab.mkv'), 'movie|Perfect Blue|1997|3D FTAB|'],
  [read('Perfect Blue (1997)_3D_htab.mkv'), 'movie|Perfect Blue|1997|3D HTAB|'],
  [read('Perfect Blue (1997) - 1080p 3D MVC.mkv'), 'movie|Perfect Blue|1997|1080p 3D MVC|'],
  // Episodes have none of these.
  [read('Severance - S01E01 - Part 1.mkv'), 'tv|Severance|||'],

  // New names.
  [buildName({ ...akira, version: '1080p' }, 'basic'), 'Akira (1988) - 1080p'],
  [buildName({ ...akira, version: '1080p', split: 'cd1' }, 'dub'), 'Akira (1988) - 1080p [English Dub]-cd1'],
  [buildFromPattern({ ...akira, version: '1080p', split: 'cd1' }, DEFAULT_PATTERN), 'Akira (1988) - 1080p-cd1'],
  [read(`${buildName({ ...akira, version: '3D HSBS', split: 'cd1' }, 'basic')}.mkv`), 'movie|Akira|1988|3D HSBS|cd1'],

  // Several versions: the folder's exact name in front. One version, or one in parts, doesn't need it.
  [files([{ naming: { ...akira, version: '1080p' } }, { naming: { ...akira, version: '2160p' } }]), `${FOLDER} - 1080p / ${FOLDER} - 2160p`],
  [files([{}, { naming: { ...akira, version: 'Directors Cut' } }]), `${FOLDER} / ${FOLDER} - Directors Cut`],
  [files([{ naming: { ...akira, split: 'cd1' } }, { naming: { ...akira, split: 'cd2' } }]), 'Akira (1988)-cd1 / Akira (1988)-cd2'],
  [files([{ naming: { ...akira, version: '1080p' } }]), 'Akira (1988) - 1080p'],
  [files([{ naming: { ...akira, version: '1080p' }, pattern: DEFAULT_PATTERN }, { style: 'dub' }]), `${FOLDER} - 1080p / ${FOLDER} [English Dub]`],
  [files([{ naming: { ...akira, version: '1080p' } }, { fixed: 'my own name' }]), `${FOLDER} - 1080p / (kept)`],
  // Not in a movie folder, or in different ones.
  [files([{ folder: undefined, naming: { ...akira, version: '1080p' } }, { folder: undefined }]), 'Akira (1988) - 1080p / Akira (1988)'],
  [files([{ naming: { ...akira, version: '1080p' } }, { folder: 'Akira (1988)' }]), 'Akira (1988) - 1080p / Akira (1988)'],
]

const failed = checks.filter(([got, want]) => got !== want)
for (const [got, want] of failed) console.error(`FAIL: got ${got}\n     want ${want}`)
console.log(`${checks.length - failed.length} of ${checks.length} passed`)
if (failed.length) process.exit(1)
