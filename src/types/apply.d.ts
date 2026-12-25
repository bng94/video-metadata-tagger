// What applying changes sends to the main process, and what comes back.

import type { FieldValues } from '../shared/fields'
import type { MoveTarget } from '../shared/library'
import type { NfoData, NfoPlan } from '../shared/nfo'
import type { MediaKind } from './media'

/** Asks whether a folder can move into the layout as one. */
export interface FolderMoveRequest {
  dir: string
  /** The folder's videos that are set to move. */
  items: { path: string; move: MoveTarget }[]
}

/** Asks what .nfo applying would write for a video. */
export interface NfoPreviewRequest {
  path: string
  newName?: string
  /** Missing while it isn't known if this is a movie or an episode: only the current .nfo comes back. */
  data?: NfoData
}

/** The .nfo a video has now, and the one applying would write. */
export interface NfoPreview extends NfoPlan {
  /** The .nfo's name after applying. */
  name: string
  /** What's in the .nfo now. Missing when the video has none. */
  current?: string
  currentName?: string
}

/** Where a folder's videos go, and whether the folder itself moves there. */
export interface FolderMovePlan {
  /** The season (or movie) folder the videos end up in. */
  to?: string
  /** The folder itself is moved and renamed to `to`, with everything in it. */
  isWholeFolder: boolean
  /** Why the videos move one by one instead. */
  reason?: string
  /** The show folder doesn't exist yet and will be created. */
  isNewShowFolder?: boolean
  /** The show (or movie) folder the videos go in, known even when they move one by one. */
  showDir?: string
  /** Every folder the videos go to, with how many of them are already there. */
  groups?: FolderMoveGroup[]
  error?: string
}

export interface FolderMoveGroup {
  to: string
  /** The videos that go there. */
  paths: string[]
  count: number
  /** Videos already in `to`, which don't move. */
  inPlace: number
}

/** Theme music and backdrop videos picked in the folder panel, copied into the show folder. */
export interface Extras {
  /** One song, saved as "theme.<ext>". */
  theme?: string
  /** Videos, saved in a "backdrops" folder. */
  backdrops?: string[]
}

/** Two or more videos that end up with the same name apart from the extension, or had it until now. */
export interface SharedName {
  /**
   * - 'folder': in the same folder after applying, so they share their subtitles, .nfo and artwork.
   * - 'parting': in the same folder now, but not after. The first one changed takes those files.
   * - 'elsewhere': the same episode name in different folders of the series.
   */
  kind: 'folder' | 'parting' | 'elsewhere'
  /** The videos as they are now, with full paths. */
  paths: string[]
  /** 'parting': the video that takes the subtitles, .nfo and artwork. */
  taker?: string
}

/** What Review warns about before anything is written. */
export interface NameCheck {
  /** Files that will be skipped because their new name is taken: by path, the video that has it. */
  taken: Record<string, string>
  shared: SharedName[]
  /** Folders of the series that couldn't be read, so they weren't checked. */
  unread: string[]
}

export interface NameCheckItem {
  item: ApplyItem
  /** The video's show or movie, also when it isn't moving, to find the rest of the series. */
  target?: MoveTarget
}

export interface ApplyItem {
  path: string
  kind?: MediaKind
  newName?: string
  fields: FieldValues
  /** Write or update a .nfo next to the video, after any rename. */
  nfo?: NfoData
  /** The video already has a .nfo, so it's updated rather than created. */
  hasNfo?: boolean
  /** Move the video, and files with its name, into the Jellyfin folder for its show or movie. */
  move?: MoveTarget
}

/** One part of updating a video, in the order they're done. */
export type ApplyStep = 'details' | 'rename' | 'move' | 'nfo'

/** A folder that was moved or renamed as a whole while applying. */
export interface FolderMove {
  from: string
  to: string
}

/** Everything applying did: each video's result, and the folders that moved as a whole. */
export interface ApplyOutcome {
  results: ApplyResult[]
  folders: FolderMove[]
  /** The user stopped it before every file was done. */
  isCancelled?: boolean
}

/**
 * Why a file couldn't be changed. "fix": something about it has to change in the app first, so trying
 * again would only fail again. The others can go away by themselves or outside the app.
 */
export type FailureReason = 'busy' | 'denied' | 'offline' | 'fix' | 'other'

export interface ApplyResult {
  path: string
  isOk: boolean
  newPath?: string
  error?: string
  /** Set when something failed, also when that was only the .nfo. */
  reason?: FailureReason
  /** The parts that were done, also when a later one failed. */
  done?: ApplyStep[]
  /** Its folder moved as a whole and took it along. */
  isMovedWithFolder?: boolean
  /** The video was updated, but something smaller (like the .nfo) wasn't. */
  warning?: string
  /** Not changed because the user stopped applying. */
  isCancelled?: boolean
}

export interface LockImport {
  added: number
  total: number
}
