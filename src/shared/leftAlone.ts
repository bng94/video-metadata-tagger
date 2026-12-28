// What a scan leaves alone, because it isn't an episode or a movie of its own: Jellyfin's extras
// (https://jellyfin.org/docs/general/server/media/movies/#extras) and copies of whole discs.
//
//   Akira (1988)\trailers\Teaser.mp4            a folder for extras
//   Akira (1988)\Akira (1988)-trailer.mp4       a name that ends as an extra's
//   Tokyo Godfathers (2003)\VIDEO_TS\*.VOB      a DVD, where every file has to keep its name

import { VIDEO_EXTENSIONS } from './fields.ts'
import { isSeasonFolder, tmdbIdOfFolder } from './folderNames.ts'
import { baseName, isDiscFolder, isExtrasFolder, isLibraryFolder, isSkippedFolder, parentDir } from './library.ts'

const EPISODE_CODE = /(?<![a-z0-9])s\d{1,2}\s?-?\s?e\d{1,4}(?!\d)|\b\d{1,2}x\d{1,3}\b/i

/**
 * A trailer, sample or other extra, by the end of its name.
 *
 * @example isExtraVideo('Akira (1988)-trailer.mp4') // true
 * @example isExtraVideo('Severance - S01E05 - The Trailer.mkv') // false: an episode's title
 */
export const isExtraVideo = (fileName: string): boolean => {
  const stem = fileName.replace(/\.[^.]+$/, '')
  if (/^(trailer|sample)$/i.test(stem)) return true
  if (/-(trailer|sample|scene|clip|interview|behindthescenes|deleted|deletedscene|featurette|short|other|extra)$/i.test(stem)) return true
  return /[._ ](trailer|sample)$/i.test(stem) && !EPISODE_CODE.test(stem)
}

const isVideo = (name: string) => VIDEO_EXTENSIONS.includes(/\.[^.]+$/.exec(name)?.[0].toLowerCase() ?? '')

/** Folders where videos of all kinds end up, so a folder in them called "Shorts" may be the user's own. */
const isMixedFolder = (name: string) => isLibraryFolder(name) || /^(downloads?|videos?|desktop|documents|new folder|completed?|jellyfin|plex)$/i.test(name)

/** Whether a folder holds one show, season or movie, going by its name and the names of what's in it. */
const isTitleFolder = (dir: string, contents: string[]): boolean => {
  const name = baseName(dir)
  // The top of a drive or network share is a library, whatever is in it.
  if (!parentDir(dir) || isMixedFolder(name)) return false
  if (isSeasonFolder(name) || /\((19|20)\d\d\)/.test(name) || tmdbIdOfFolder(name)) return true
  return contents.some((c) => isVideo(c) || isSeasonFolder(c) || isDiscFolder(c))
}

/**
 * Tells which folders directly in `dir` a scan leaves out. `contents` is everything in `dir`, by name.
 * "Movies\Shorts" is read like any other folder, "Akira (1988)\Shorts" isn't.
 */
export const folderSkipper = (dir: string, contents: string[]): ((name: string) => boolean) => {
  const hasExtras = isTitleFolder(dir, contents)
  return (name) => isSkippedFolder(name) || (hasExtras && isExtrasFolder(name))
}
