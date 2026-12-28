// TMDB matches, searches and the matches the user saves.

import type { FieldId, FieldValues } from '../shared/fields'
import type { Naming } from '../shared/naming'
import type { NfoIds, Placement } from '../shared/nfo'
import type { Doubt } from '../shared/problems'
import type { MediaKind } from './media'

export type Confidence = 'high' | 'check' | 'none'

export interface Candidate {
  type: MediaKind
  id: number
  name: string
  originalName?: string
  year?: number
  overview?: string
  /** Full URL of a small poster image, when TMDB has one. */
  poster?: string
  /** Set when an IMDb episode ID pointed at one specific episode. */
  season?: number
  episode?: number
  episodeName?: string
  /** The season's own name and first year, for a result pinned to a whole season. */
  seasonName?: string
  seasonYear?: number
  /** Set when an IMDb ID or link found it. */
  imdbUrl?: string
  /** Page on TMDB, so the user can check it's the right one. */
  url: string
}

export interface SearchRequest {
  query: string
  type: MediaKind
  year?: number
  /** The file's own year. Not a filter: it only puts the show from that year first. */
  hintYear?: number
}

/** The title behind an IMDb ID that TMDB has no link to, from Wikidata and Wikipedia. */
export interface SourceTitle {
  name: string
  year?: number
  overview?: string
  poster?: string
}

export interface SearchResponse {
  results: Candidate[]
  /** The ID or link pointed right at these results, so they aren't guesses. */
  isExact?: boolean
  /** Set when TMDB has no link to the IMDb ID: its page, and its title when known. Then the results come from a title search. */
  imdb?: { url: string; title?: SourceTitle }
  /** How the query was understood, e.g. "IMDb ID tt0106064". */
  matchedBy?: string
  /** Shown above the results, e.g. when a typed episode wasn't found but its shows were. */
  note?: string
}

export interface Match {
  confidence: Confidence
  type?: MediaKind
  id?: number
  label: string
  note?: string
  /** Why it may be the wrong one, short enough for the file list. `note` says it in full. */
  doubt?: Doubt
  rename?: string
  /** Pieces used to build the filename in each name style. */
  naming?: Naming
  values: FieldValues
  /** Fields to empty if the file has something there, e.g. an old Subtitle. */
  clear?: FieldId[]
  /** TMDB, IMDb and TVDB IDs of the movie or episode, for .nfo files. */
  ids?: NfoIds
  /** When the episode aired or the movie came out (YYYY-MM-DD), for .nfo files. */
  date?: string
  /** For a special (Season 0): where it aired among the regular episodes. */
  placement?: Placement
}

/** Lets the user pin a file (or every file of the same parsed show) to a TMDB entry. */
export interface MatchOverride {
  type: MediaKind
  id: number
  season?: number
  episode?: number
}

/** A match remembered for every file with this name, kept in the app's data folder. */
export interface SavedMatch {
  /** The show or movie name as read from filenames, e.g. "Power Rangers Mystic Force". */
  title: string
  type: MediaKind
  id: number
  /** TMDB name shown in Settings, e.g. "Power Rangers (1993)". */
  name: string
  /** TV only: puts every file in this season, each keeping its episode number. */
  season?: number
  savedAt: string
}
