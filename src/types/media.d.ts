// Video files as the scanner finds them.

import type { Container, FieldValues } from '../shared/fields'
import type { Placement } from '../shared/nfo'

export type MediaKind = 'movie' | 'tv'

export interface ParsedName {
  kind: MediaKind | 'unknown'
  title: string
  /** A second title to try if the first finds nothing, e.g. the show folder's name. */
  altTitle?: string
  year?: number
  season?: number
  episode?: number
  /** Episode number counted from the start of the show (common in anime). */
  isAbsolute?: boolean
  /** The file holds more than one episode ("S01E01-E02"); `episode` is the first. */
  isMultiEpisode?: boolean
  /** The letter after the episode number, as in "S07E05a": half an episode, or a short that goes with it. */
  partLetter?: string
  /** The episode's title in the filename: "Hide" in "Doctor Who - S07E10 - Hide". */
  episodeTitle?: string
  /** The TMDB id on the show or movie folder, e.g. 2328 from "Power Rangers (1993) [tmdbid-2328]". */
  tmdbId?: number
  /** Movies only: the version it is, e.g. "1080p" in "Akira (1988) - 1080p". Its 3D format counts as one. */
  version?: string
  /** Movies only: the part of a movie split over several files, e.g. "cd1". */
  split?: string
}

export interface FileInfo {
  duration?: string
  resolution?: string
  frameRate?: string
  audio?: string
  created?: string
  size: string
}

export interface MediaFile {
  path: string
  name: string
  ext: string
  container: Container
  info: FileInfo
  current: FieldValues
  parsed: ParsedName
  /** The title in the .nfo next to the video, if there is one. Jellyfin shows it instead of TMDB's. */
  nfoTitle?: string
  /** There's a .nfo with this video's name next to it. */
  hasNfo?: boolean
  /** Where that .nfo lists the video among the regular episodes, for a special. */
  nfoPlacement?: Placement
  /** That .nfo gives two spots, after one season and before another. The first is nfoPlacement. */
  nfoSpotConflict?: [Placement, Placement]
}

/** What a video's .nfo says, read on its own because Jellyfin or the user can change it while the app is open. */
export type NfoState = Pick<MediaFile, 'hasNfo' | 'nfoTitle' | 'nfoPlacement' | 'nfoSpotConflict'>
