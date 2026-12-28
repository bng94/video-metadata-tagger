// Checks where theme music and backdrop videos go. Run with: npm test
import assert from 'node:assert/strict'
import { cleanName, extrasHome, extrasLevel, introName, isBackdropImage, isThemeSong, ownerOf, planExtras, startingName, type ExtraPick, type FoundExtras } from '../src/shared/extras.ts'
import type { MoveTarget } from '../src/shared/library.ts'

const SHOW = 'X:\\TV\\Severance (2022) [tmdbid-95396]'
const S1 = `${SHOW}\\Season 1`
const S2 = `${SHOW}\\Season 2`
const nothing: FoundExtras = { theme: [], backdrops: [], images: [] }
const song = (path?: string, removes?: string): ExtraPick => ({ kind: 'theme', path, removes })
const clip = (path: string): ExtraPick => ({ kind: 'backdrops', path })
const placesOf = (picks: ExtraPick[], found: FoundExtras) => planExtras([{ dir: S2, picks }], [found]).map((p) => p.to)

const named = (kind: ExtraPick['kind'], path: string, name: string): ExtraPick => ({ kind, path, name })
const rename = (renames: string, name: string, kind: ExtraPick['kind'] = 'theme'): ExtraPick => ({ kind, renames, name })

// Only a song called "theme" works outside theme-music. Every other name goes where Jellyfin reads any name.
assert.deepEqual(placesOf([named('theme', 'D:\\Opening.MP3', 'theme')], nothing), ['theme.mp3'])
assert.deepEqual(placesOf([named('theme', 'D:\\a.mp3', 'theme-op')], nothing), ['theme-music/theme-op.mp3'])
assert.deepEqual(placesOf([named('backdrops', 'D:\\a.mp4', 'S2Intro')], nothing), ['backdrops/S2Intro.mp4'])
assert.deepEqual(placesOf([named('images', 'D:\\a.PNG', 'backdrop'), named('images', 'D:\\b.jpg', 'backdrop1'), named('images', 'D:\\c.jpg', 'beach')], nothing), ['backdrop.png', 'backdrop1.jpg', 'extrafanart/beach.jpg'])

// Nothing takes a name that's in use, under any extension.
const hasTheme: FoundExtras = { ...nothing, theme: [`${S2}\\theme.mp3`] }
assert.deepEqual(placesOf([named('theme', 'D:\\a.flac', 'theme')], hasTheme), ['theme-music/theme.flac'])
assert.deepEqual(placesOf([named('theme', 'D:\\a.flac', 'Theme-OP')], { ...nothing, theme: [`${S2}\\theme-music\\theme-op.mp3`] }), ['theme-music/Theme-OP (2).flac'])
assert.deepEqual(placesOf([clip('D:\\x.mp4'), clip('E:\\x.mp4')], nothing), ['backdrops/x.mp4', 'backdrops/x (2).mp4'])
assert.deepEqual(placesOf([named('images', 'D:\\a.jpg', 'backdrop')], { ...nothing, images: [`${S2}\\backdrop.png`, `${S2}\\backdrop1.jpg`] }), ['backdrop2.jpg'])

// A name that's typed can't leave the folder.
assert.equal(cleanName(' ..\\..\\a:b?.'), 'ab')
assert.deepEqual(placesOf([named('backdrops', 'D:\\a.mp4', '../../x')], nothing), ['backdrops/x.mp4'])

// What a new file starts out as.
const start = (kind: ExtraPick['kind'], path: string, taken: string[]) => startingName({ kind, path, intro: 'S2Intro', taken: new Set(taken) })
assert.deepEqual(start('theme', 'D:\\a.mp3', []), { name: 'theme' })
assert.deepEqual(start('theme', 'D:\\a.mp3', ['theme']), { name: 'theme-op' })
assert.deepEqual(start('theme', 'D:\\a.mp3', ['theme', 'theme-music/theme-op']), { name: 'theme-ed' })
assert.deepEqual(start('theme', 'D:\\theme-battle.mp3', ['theme', 'theme-music/theme-op', 'theme-music/theme-ed']), { custom: 'battle', name: 'theme-battle' })
assert.deepEqual(start('backdrops', 'D:\\clip.mp4', []), { name: 'S2Intro' })
assert.deepEqual(start('backdrops', 'D:\\clip.mp4', ['backdrops/s2intro']), { custom: 'clip', name: 'clip' })
assert.deepEqual(start('images', 'D:\\a.jpg', ['backdrop', 'backdrop1']), { name: 'backdrop2' })
assert.equal(introName(S2), 'S2Intro')
assert.equal(introName('X:\\Downloads\\severance.s05', 5), 'S5Intro')
assert.equal(introName(SHOW), 'Intro')

// Renaming frees the old name for another file, and the file stays in its folder.
assert.deepEqual(placesOf([named('theme', 'D:\\new.mp3', 'theme'), rename(`${S2}\\theme.mp3`, 'theme-ed')], hasTheme), ['theme-music/theme-ed.mp3', 'theme.mp3'])
assert.deepEqual(placesOf([rename(`${S2}\\theme.mp3`, 'Theme')], hasTheme), ['Theme.mp3'])
assert.equal(planExtras([{ dir: S2, picks: [rename(`${S1}\\theme.mp3`, 'theme-op')] }], [nothing])[0].dir, S1)

// Only the picked file is replaced or deleted. The file that takes its place takes its name.
const three: FoundExtras = { ...nothing, theme: [`${S2}\\theme.mp3`, `${S2}\\theme-music\\a.mp3`, `${S2}\\theme-music\\b.mp3`] }
assert.deepEqual(placesOf([song('D:\\new.mp3', `${S2}\\theme.mp3`)], three), ['theme.mp3'])
assert.deepEqual(placesOf([song('D:\\new.flac', `${S2}\\theme.mp3`)], three), ['theme.flac'])
assert.deepEqual(placesOf([song('D:\\new.mp3', `${S2}\\theme-music\\a.mp3`)], three), ['theme-music/a.mp3'])
assert.deepEqual(placesOf([named('theme', 'D:\\new.mp3', 'theme'), song(undefined, `${S2}\\theme.mp3`)], three), [undefined, 'theme.mp3'])
// A replaced theme keeps its place ahead of a new song, whatever was picked first.
assert.deepEqual(placesOf([named('theme', 'D:\\x.mp3', 'theme-op'), song('D:\\y.mp3', `${S2}\\theme.mp3`)], three), ['theme.mp3', 'theme-music/theme-op.mp3'])
// A file in another folder doesn't free a name here.
assert.deepEqual(placesOf([song('D:\\new.mp3', `${SHOW}\\theme.mp3`)], three), ['theme-music/theme.mp3'])
assert.equal(ownerOf(`${S2}\\theme-music\\a.mp3`), S2)
assert.equal(ownerOf(`${S2}\\theme.mp3`), S2)

assert.ok(['backdrop.jpg', 'backdrop2.webp', 'backdrop-1.jpg', 'fanart.png', 'Akira (1988)-fanart.jpg', 'art-1.jpg'].every(isBackdropImage))
assert.ok(!['cover.jpg', 'poster.jpg', 'season02-fanart.jpg', 'clearart.png', 'backdrop.mp4'].some(isBackdropImage))
assert.ok(isThemeSong('Theme.mp3') && !isThemeSong('theme 2.mp3') && !isThemeSong('theme.mp4') && !isThemeSong('theme.txt'))

const target = (season: number): MoveTarget => ({ kind: 'tv', base: 'Severance (2022)', tmdbId: 95396, season })
const akira: MoveTarget = { kind: 'movie', base: 'Akira (1988)', tmdbId: 149 }
const paprika: MoveTarget = { kind: 'movie', base: 'Paprika (2006)', tmdbId: 4977 }
const level = (dir: string, targets: MoveTarget[], hasSeasons = false) => extrasLevel({ dir, hasSeasons, videos: targets.map((t, i) => ({ path: `${dir}\\${i}.mp4`, target: t })) })

assert.equal(level(S1, [target(1)]), 'season')
assert.equal(level(SHOW, [], true), 'series')
assert.equal(level(SHOW, [target(1)]), 'series')
assert.equal(level('X:\\Downloads\\severance.s02.1080p', [target(2)]), 'season')
assert.equal(level('X:\\Downloads\\severance.complete', [target(1), target(2)]), 'series')
assert.equal(level('X:\\Movies\\Akira (1988)', [akira]), 'movie')
assert.equal(level('X:\\Movies', [akira]), undefined)
assert.equal(level('X:\\Downloads', [akira, paprika]), undefined)
assert.equal(level('X:\\Something', []), 'folder')

// The folder follows its videos: the season's files go with the season, never into the series folder.
const from = 'X:\\Downloads\\severance.s02'
const videos = [1, 2, 3].map((n) => ({ path: `${from}\\${n}.mp4`, target: target(2) }))
const home = (levelIs: 'season' | 'series', whereIs: (p: string) => string) => extrasHome({ dir: from, level: levelIs, videos, whereIs })
const toS2 = (p: string) => p.replace(from, S2)
assert.equal(home('season', (p) => p), from)
assert.equal(home('season', toS2), S2)
assert.equal(home('series', toS2), SHOW)
assert.equal(home('season', (p) => (p.endsWith('3.mp4') ? `${SHOW}\\Season 00\\3.mp4` : toS2(p))), S2)
// One stray video that leaves doesn't take them along.
assert.equal(home('season', (p) => (p.endsWith('3.mp4') ? `${SHOW}\\Season 00\\3.mp4` : p)), from)

console.log('Theme music and backdrops go where they belong.')
