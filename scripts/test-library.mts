// Checks for the Jellyfin folder layout. Run with: npm test
import { showPatternFor, showPatternParts, baseName, isListedFolder, isSkippedFolder, destinationDir, inLayout, inPlace, isSeasonFolderFor, seasonFolderName, showFolderName, isShowFolder, isInFolder, libraryRootOf, parentDir, plainNameFolderAbove, sameSeasonFolder, shouldMoveVideo, withSeparator } from '../src/shared/library.ts'
import { isSeasonFolder, seasonOfFolder, seasonStyleOf, tmdbIdOfFolder } from '../src/shared/folderNames.ts'

const PR = '\\\\MediaServer\\TV Shows\\Power Rangers Mystic Force\\Power Rangers Mystic Force Episode 05.mp4'
const DW = 'Y:\\Doctor Who (2005)\\Doctor Who Series 07\\Doctor Who (2005) - S07E01.mp4'

const MF = { kind: 'tv', base: 'Power Rangers (1993)', season: 14 } as const

const thrown = (f: () => unknown) => {
  try {
    return String(f())
  } catch (e) {
    return 'throws: ' + (e as Error).message
  }
}

const cases: [string, string][] = [
  [String(parentDir('Y:\\Doctor Who (2005)')), 'Y:\\'],
  [String(parentDir('Y:\\')), 'undefined'],
  [String(parentDir('\\\\MediaServer\\TV Shows\\Power Rangers')), '\\\\MediaServer\\TV Shows'],
  [String(parentDir('\\\\MediaServer\\TV Shows')), 'undefined'],
  [String(parentDir('/Volumes/TV/Show')), '/Volumes/TV'],
  [baseName('Y:\\Doctor Who (2005)\\'), 'Doctor Who (2005)'],
  [String(isSeasonFolder('Doctor Who Series 07')), 'true'],
  // Jellyfin-style season folders: the number after the season word, the rest is a label.
  [String(seasonOfFolder('Season 14 - Power Rangers Mystic Force')), '14'],
  [String(seasonOfFolder('Power Rangers Mystic Force Season 14')), '14'],
  [String(seasonOfFolder('Season 00')), '0'],
  [String(seasonOfFolder('Specials')), '0'],
  [String(seasonOfFolder('S07')), '7'],
  [String(seasonOfFolder('Power Rangers (1993) [tmdbid-2328]')), 'undefined'],
  [String(seasonOfFolder('Power Rangers Ninja Storm')), 'undefined'],
  [String(seasonOfFolder('Seasons of Love')), 'undefined'],
  [String(tmdbIdOfFolder('Power Rangers (1993) [tmdbid-2328]')), '2328'],
  [String(tmdbIdOfFolder('Power Rangers (1993) {tmdb-2328}')), '2328'],
  [String(tmdbIdOfFolder('Power Rangers (1993) [tvdbid-71158]')), 'undefined'],
  // A titled season folder still counts when finding the library and show folders.
  [String(libraryRootOf('\\\\NAS\\TV Shows\\Power Rangers (1993) [tmdbid-2328]\\Season 14 - Mystic Force\\a.mp4')), '\\\\NAS\\TV Shows'],
  [String(isSeasonFolderFor('Power Rangers Mystic Force Season 14', 14)), 'true'],
  [String(isSeasonFolder('Season 1')), 'true'],
  [String(isSeasonFolder('S02')), 'true'],
  [String(isSeasonFolder('Specials')), 'true'],
  [String(isSeasonFolder('Power Rangers Mystic Force')), 'false'],
  [String(isSeasonFolder('Blake 7')), 'false'],
  [String(libraryRootOf(PR)), '\\\\MediaServer\\TV Shows'],
  [String(libraryRootOf(DW)), 'Y:\\'],
  [String(libraryRootOf('\\\\MediaServer\\TV Shows\\loose.mp4')), '\\\\MediaServer\\TV Shows'],
  [String(libraryRootOf('\\\\MediaServer\\Media\\x.mp4')), '\\\\MediaServer\\Media'],
  [String(libraryRootOf('/home/me/Videos/Show/x.mkv')), '/home/me/Videos'],
  [String(isShowFolder({ folder: 'Power Rangers (1993)', base: 'Power Rangers (1993)', tmdbId: 2328 })), 'true'],
  [String(isShowFolder({ folder: 'power rangers (1993) [tvdbid-71158]', base: 'Power Rangers (1993)' })), 'true'],
  [String(isShowFolder({ folder: 'Anything [tmdbid-2328]', base: 'Power Rangers (1993)', tmdbId: 2328 })), 'true'],
  [String(isShowFolder({ folder: 'Power Rangers Mystic Force', base: 'Power Rangers (1993)', tmdbId: 2328 })), 'false'],
  // New show folder, with the TMDB ID so Jellyfin can't pick the wrong show.
  [destinationDir({ target: { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 14 }, videoPath: PR, existing: ['Power Rangers Mystic Force'] }),
    '\\\\MediaServer\\TV Shows\\Power Rangers (1993) [tmdbid-2328]\\Season 14'],
  // An existing show folder is reused as it's named.
  [destinationDir({ target: { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 14 }, videoPath: PR, existing: ['Power Rangers (1993)'] }),
    '\\\\MediaServer\\TV Shows\\Power Rangers (1993)\\Season 14'],
  [destinationDir({ target: { kind: 'tv', base: 'Doctor Who (2005)', tmdbId: 57243, season: 0 }, videoPath: DW, existing: ['Doctor Who (2005)'] }), 'Y:\\Doctor Who (2005)\\Season 00'],
  [destinationDir({ target: { kind: 'tv', base: 'Doctor Who (2005)', season: 7 }, videoPath: DW, existing: ['Doctor Who (2005)'] }), 'Y:\\Doctor Who (2005)\\Season 7'],
  [destinationDir({ target: { kind: 'movie', base: 'Spirited Away (2001)', tmdbId: 129 }, videoPath: 'M:\\Movies\\Spirited Away\\sa.mkv', existing: [] }), 'M:\\Movies\\Spirited Away (2001) [tmdbid-129]'],
  [destinationDir({ target: { kind: 'movie', base: 'Alien - Covenant (2017)', root: 'M:\\Films' }, videoPath: 'C:\\x\\a.mkv', existing: [] }), 'M:\\Films\\Alien - Covenant (2017)'],
  [thrown(() => destinationDir({ target: { kind: 'tv', base: 'X (2000)' }, videoPath: PR, existing: [] })), 'throws: Needs a season number to pick the Season folder.'],
  [thrown(() => destinationDir({ target: { kind: 'tv', base: 'X (2000)', season: 1 }, videoPath: '\\\\MediaServer\\TV Shows\\x.mp4'.replace('TV Shows', 'Share1'), existing: [] })),
    "throws: Couldn't tell which folder is the library. Pick it with Library folder."],
  // A show folder another tool tagged "{tmdb-2328}" is still found and reused, so no second one is made.
  [destinationDir({ target: { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 14 }, videoPath: PR, existing: ['Power Rangers {tmdb-2328}'] }),
    '\\\\MediaServer\\TV Shows\\Power Rangers {tmdb-2328}\\Season 14'],
  [String(isShowFolder({ folder: 'Power Rangers (1993) {tmdb-2328}', base: 'Power Rangers (1993)' })), 'true'],
  [String(isShowFolder({ folder: 'Whatever {tmdb-2328}', base: 'Power Rangers (1993)', tmdbId: 2328 })), 'true'],
  [String(inPlace('T:\\Power Rangers (1993) [tmdbid-2328]\\Season 14\\a.mp4', { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 14 })), 'true'],
  [String(inPlace('T:\\Power Rangers (1993)\\Season 13\\a.mp4', { kind: 'tv', base: 'Power Rangers (1993)', season: 14 })), 'false'],
  [String(inPlace(PR, { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 14 })), 'false'],
  [String(inPlace('M:\\Movies\\Spirited Away (2001)\\sa.mkv', { kind: 'movie', base: 'Spirited Away (2001)' })), 'true'],
  // Folder patterns.
  [showFolderName({ base: 'Power Rangers (1993)', tmdbId: 2328 }), 'Power Rangers (1993) [tmdbid-2328]'],
  [showFolderName({ base: 'Power Rangers (1993)', tmdbId: 2328, showPattern: '{series}' }), 'Power Rangers'],
  [showFolderName({ base: 'Power Rangers (1993)', tmdbId: 2328, showPattern: '{series} [tvdbid-{tmdbid}]' }), 'Power Rangers [tvdbid-2328]'],
  [showFolderName({ base: 'No Year Show', showPattern: '{series} ({year}) {id}' }), 'No Year Show'],
  [showFolderName({ base: 'X (2000)', showPattern: '{id}' }), 'X (2000)'],
  [seasonFolderName({ base: 'X', season: 14 }), 'Season 14'],
  [seasonFolderName({ base: 'X', season: 0 }), 'Season 00'],
  // Show folder: the name always, year and ID optional. Old free-form patterns keep only those parts.
  [showPatternFor({ hasYear: true, hasId: true }), '{series} ({year}) {id}'],
  [showPatternFor({ hasYear: false, hasId: false }), '{series}'],
  [showFolderName({ base: 'Power Rangers (1993)', tmdbId: 2328, showPattern: showPatternFor({ hasYear: false, hasId: true }) }), 'Power Rangers [tmdbid-2328]'],
  [JSON.stringify(showPatternParts('{series} [tvdbid-{tmdbid}]')), JSON.stringify({ hasYear: false, hasId: true })],
  // Always "Season N" first, then the user's label. The TMDB title is only offered, never added by itself.
  [seasonFolderName({ season: 14, seasonLabel: 'Mystic Force' }), 'Season 14 - Mystic Force'],
  [seasonFolderName({ season: 14, seasonTitle: 'Mystic Force' } as never), 'Season 14'],
  [seasonFolderName({ season: 3, seasonLabel: '  ' }), 'Season 3'],
  [seasonFolderName({ season: 3, isSeasonPadded: true }), 'Season 03'],
  [seasonFolderName({ season: 7, seasonWord: 'Series' }), 'Series 7'],
  [seasonFolderName({ season: 11, seasonLabel: 'Ninja: Storm?.' }), 'Season 11 - Ninja Storm'],
  // The current folder's label and number style are read back.
  [JSON.stringify(seasonStyleOf('Season 11 - Ninja Storm')), JSON.stringify({ season: 11, label: 'Ninja Storm', isPadded: false })],
  [JSON.stringify(seasonStyleOf('Power Rangers Mystic Force Season 14')), JSON.stringify({ season: 14, label: 'Power Rangers Mystic Force', isPadded: false })],
  [JSON.stringify(seasonStyleOf('Season 03')), JSON.stringify({ season: 3, label: '', isPadded: true })],
  [JSON.stringify(seasonStyleOf('S07 - Lost Galaxy')), JSON.stringify({ season: 7, label: 'Lost Galaxy', isPadded: true })],
  [String(seasonStyleOf('Power Rangers Ninja Storm')), 'undefined'],
  // Library folder picked as the show folder itself, or one of its Season folders: no second show folder inside.
  [destinationDir({ target: { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 12, seasonLabel: 'Dino Thunder', root: '\\\\NAS\\TV\\Power Rangers (1993) [tmdbid-2328]' }, videoPath: '\\\\NAS\\TV\\Power Rangers Dino Thunder\\a.mp4', existing: ['Season 14'] }),
    '\\\\NAS\\TV\\Power Rangers (1993) [tmdbid-2328]\\Season 12 - Dino Thunder'],
  [destinationDir({ target: { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 12, root: '\\\\NAS\\TV\\Power Rangers (1993) [tmdbid-2328]\\Season 14' }, videoPath: '\\\\NAS\\TV\\Power Rangers Dino Thunder\\a.mp4', existing: [] }),
    '\\\\NAS\\TV\\Power Rangers (1993) [tmdbid-2328]\\Season 12'],
  // Automatic: the existing show folder next to the Dino Thunder folder is reused.
  [destinationDir({ target: { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 12 }, videoPath: '\\\\NAS\\TV\\Power Rangers Dino Thunder\\a.mp4', existing: ['Power Rangers Dino Thunder', 'Power Rangers (1993) [tmdbid-2328]'] }),
    '\\\\NAS\\TV\\Power Rangers (1993) [tmdbid-2328]\\Season 12'],
  // A plain "Season 14" still counts as a Jellyfin folder even when the pattern adds the title.
  [String(isSeasonFolderFor('Season 14', 14)), 'true'],
  [String(isSeasonFolderFor('Season 14 - Mystic Force', 14)), 'true'],
  [String(isSeasonFolderFor('Season 13', 14)), 'false'],
  [String(isSeasonFolderFor('Specials', 0)), 'true'],
  [String(isSeasonFolderFor('Mystic Force', 14)), 'false'],
  [String(inLayout('\\\\NAS\\TV\\Power Rangers (1993) [tmdbid-2328]\\Season 14\\a.mp4', { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 14, seasonLabel: 'Mystic Force' })), 'true'],
  [String(inPlace('\\\\NAS\\TV\\Power Rangers (1993) [tmdbid-2328]\\Season 14\\a.mp4', { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 14, seasonLabel: 'Mystic Force' })), 'false'],
  [String(inLayout('\\\\NAS\\TV\\Power Rangers Mystic Force\\a.mp4', { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 14 })), 'false'],
  [destinationDir({ target: { kind: 'tv', base: 'Power Rangers (1993)', tmdbId: 2328, season: 14, seasonLabel: 'Mystic Force', showPattern: '{series} {id}' }, videoPath: PR, existing: ['Power Rangers'] }),
    '\\\\MediaServer\\TV Shows\\Power Rangers\\Season 14 - Mystic Force'],
  [String(inPlace('T:\\Power Rangers (1993)\\Season 14 - Mystic Force\\a.mp4', { kind: 'tv', base: 'Power Rangers (1993)', season: 14, seasonLabel: 'Mystic Force' })), 'true'],
  // A folder's panel covers the folder and its subfolders, never a neighbour with a longer name.
  [String(isInFolder('\\\\NAS\\TV\\Show\\Series 06', '\\\\NAS\\TV\\Show\\Series 06')), 'true'],
  [String(isInFolder('\\\\NAS\\TV\\Show\\Series 06\\Extras', '\\\\nas\\tv\\show\\series 06\\')), 'true'],
  [String(isInFolder('\\\\NAS\\TV\\Show\\Series 06 Extras', '\\\\NAS\\TV\\Show\\Series 06')), 'false'],
  [String(isInFolder('\\\\NAS\\TV\\Show', '\\\\NAS\\TV\\Show\\Series 06')), 'false'],
  [String(isInFolder('Y:\\Show', 'Y:\\')), 'true'],
  [String(isInFolder('/Volumes/TV/Show/S1', '/Volumes/TV/Show')), 'true'],
  // Shows kept at the top of a drive: its path already ends in a separator.
  [withSeparator(parentDir('Y:\\Show')!), 'Y:\\'],
  [withSeparator('Y:\\TV'), 'Y:\\TV\\'],
  [baseName('Y:\\'), 'Y:\\'],
  // A scan leaves out a NAS's or drive's deleted files and thumbnails.
  [['#recycle', '$RECYCLE.BIN', '@eaDir', 'Backdrops', 'theme-music', 'BDMV', 'video_ts'].every(isSkippedFolder), true],
  [['Season 1', 'Recycled', 'Specials', 'Shorts'].some(isSkippedFolder), false],
  [['Season 1', 'Bonus', 'Movies', 'Theme Music Videos'].every(isListedFolder), true],
  [['theme-music', 'Extras', 'Behind the Scenes', 'BDMV', 'backdrops', 'Extrafanart', '.git', '@eaDir', 'S01E01.trickplay'].some(isListedFolder), false],
  [baseName('Y:\\TV\\'), 'TV'],
  // One folder per season: a different padding or word reuses the folder that's there.
  [String(sameSeasonFolder(['Series 06', 'Season 00'], { season: 6 })), 'Series 06'],
  [String(sameSeasonFolder(['Season 6'], { season: 6 })), 'Season 6'],
  [String(sameSeasonFolder(['Season 11 - Storm'], { season: 11, seasonLabel: 'Ninja Storm' })), 'undefined'],
  [String(sameSeasonFolder(['Season 11 - Ninja Storm'], { season: 11, seasonLabel: 'ninja storm' })), 'Season 11 - Ninja Storm'],
  [String(sameSeasonFolder(['Extras'], { season: 6 })), 'undefined'],
  // A label from Settings > Defaults uses the folder that's there, and its own label first.
  [String(sameSeasonFolder(['Season 4', 'Season 5'], { season: 5, seasonLabel: 'Turbo', isLabelDefault: true })), 'Season 5'],
  [String(sameSeasonFolder(['Season 5', 'Season 5 - Turbo'], { season: 5, seasonLabel: 'Turbo', isLabelDefault: true })), 'Season 5 - Turbo'],
  [String(sameSeasonFolder(['Season 4'], { season: 5, seasonLabel: 'Turbo', isLabelDefault: true })), 'undefined'],
  // A file's own Move choice wins over the folder's, both ways. Nothing in place or unmatched ever moves.
  [String(shouldMoveVideo({ path: PR, target: MF, isFolderMoving: true })), 'true'],
  // A video deep inside its show folder goes to that show folder, not to a second one in the subfolder.
  [destinationDir({ target: { kind: 'tv', base: 'Sherlock (2010)', season: 1, seasonWord: 'Series' }, videoPath: 'T:\\TV\\Sherlock (2010)\\Bonus\\Disc 1\\a.mp4', existing: ['Sherlock (2010)'] }), 'T:\\TV\\Sherlock (2010)\\Series 1'],
  [String(libraryRootOf('T:\\TV\\Sherlock\\Series 1\\Extras\\a.mp4', { base: 'Sherlock (2010)' })), 'T:\\TV'],
  [String(libraryRootOf('T:\\TV\\Doctor Who\\Doctor Who (2005)\\Bonus\\Disc 1\\a.mp4', { base: 'Doctor Who (2005)' })), 'T:\\TV\\Doctor Who'],
  [String(plainNameFolderAbove('T:\\TV\\Sherlock\\Bonus\\a.mp4', { base: 'Sherlock (2010)' })), 'T:\\TV\\Sherlock'],
  [String(plainNameFolderAbove('T:\\TV\\Power Rangers Mystic Force\\a.mp4', { base: 'Power Rangers (1993)' })), 'undefined'],
  [String(shouldMoveVideo({ path: PR, target: MF, isFolderMoving: false })), 'false'],
  [String(shouldMoveVideo({ path: PR, target: MF, choice: 'stay', isFolderMoving: true })), 'false'],
  [String(shouldMoveVideo({ path: PR, target: MF, choice: 'move', isFolderMoving: false })), 'true'],
  [String(shouldMoveVideo({ path: PR, choice: 'move', isFolderMoving: true })), 'false'],
  [String(shouldMoveVideo({ path: 'T:\\Power Rangers (1993)\\Season 14\\a.mp4', target: MF, choice: 'move', isFolderMoving: true })), 'false'],
]

let failed = 0
for (const [got, want] of cases) {
  const ok = got === want
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${got}${ok ? '' : `\n     want ${want}`}`)
}
console.log(failed ? `\n${failed} failed` : '\nlibrary: all passed')
if (failed) process.exit(1)
