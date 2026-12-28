// The bridge the window uses to reach the main process (window.api), set up in preload.

import type { ApplyItem, ApplyOutcome, ApplyStep, ExtrasOutcome, FolderMove, FolderMovePlan, FolderMoveRequest, LockImport, NameCheck, NameCheckItem, NfoPreview, NfoPreviewRequest } from './apply'
import type { ExtraKind, ExtraStep, FoundExtras, PlannedExtra } from '../shared/extras'
import type { MoveTarget } from '../shared/library'
import type { MediaFile, NfoState } from './media'
import type { Match, MatchOverride, SavedMatch, SearchRequest, SearchResponse } from './match'

export interface TokenStatus {
  hasToken: boolean
  isEncrypted: boolean
}

export interface UninstallInfo {
  /** False in dev mode, or when this copy wasn't installed in a way the app knows how to remove. */
  canUninstall: boolean
  /** Why canUninstall is false. */
  reason?: string
  /** Where the token, locks, saved matches and cache are kept. */
  dataFolder: string
}

export interface Api {
  tokenStatus(): Promise<TokenStatus>
  saveToken(token: string): Promise<{ isOk: boolean; error?: string }>
  clearToken(): Promise<void>
  /** Opens the folder picker at `from` (a folder, or a file whose folder is used). */
  chooseFolder(from?: string): Promise<string | undefined>
  scan(folder: string, isRecursive: boolean): Promise<MediaFile[]>
  /** The folders in a series' folder, by path. Only their names are read. */
  subfolders(dir: string): Promise<string[]>
  /** Opens the file picker at `from` (a folder, or a file whose folder is used). Empty if cancelled. */
  chooseFiles(from?: string): Promise<string[]>
  readFiles(paths: string[]): Promise<MediaFile[]>
  lookup(file: MediaFile, override?: MatchOverride): Promise<Match>
  search(request: SearchRequest): Promise<SearchResponse>
  apply(items: ApplyItem[]): Promise<ApplyOutcome>
  /** Looks for names that clash or are shared, in the whole series on disk and not just the files in the list. */
  checkNames(items: NameCheckItem[]): Promise<NameCheck>
  onApplyProgress(cb: (done: number, total: number) => void): () => void
  /** Called as each video starts, with its index in the list given to apply(). */
  onApplyCurrent(cb: (index: number) => void): () => void
  /** Called as each part of a video's update finishes. `isOk` is false when only that part failed. */
  onApplyStep(cb: (index: number, step: ApplyStep, isOk: boolean) => void): () => void
  /** Stops applying: the file being rewritten is left as it was, and the rest aren't started. */
  cancelApply(): Promise<void>
  /** Called as each folder is moved or renamed as a whole, before its videos are updated. */
  onApplyFolder(cb: (move: FolderMove) => void): () => void
  openExternal(url: string): Promise<void>
  /** Shows a video selected in File Explorer or Finder, or opens a folder there. Returns an error to show, if any. */
  showOnDisk(path: string, kind: 'file' | 'folder'): Promise<string | undefined>
  /** What each video's .nfo says right now, in the same order. */
  nfoStates(paths: string[]): Promise<NfoState[]>
  /** The .nfo this video has now, and the one applying would write (the two merged). */
  nfoPreview(request: NfoPreviewRequest): Promise<NfoPreview>
  /** Which of these files are locked. Locks are kept in the app's data folder. */
  lockStatus(paths: string[]): Promise<string[]>
  setLocks(paths: string[], shouldLock: boolean): Promise<void>
  lockCount(): Promise<number>
  /** Saves the lock list where the user picks. Undefined if cancelled. */
  exportLocks(): Promise<number | undefined>
  /** Adds locks from a file the user picks. Undefined if cancelled. */
  importLocks(): Promise<LockImport | undefined>
  listMappings(): Promise<SavedMatch[]>
  saveMapping(m: Omit<SavedMatch, 'savedAt'>): Promise<void>
  removeMapping(title: string): Promise<void>
  /** Where a folder's videos would move, and whether the whole folder moves with them. */
  folderMovePreview(request: FolderMoveRequest): Promise<FolderMovePlan>
  /** Picks files of this kind, or just one. Empty if cancelled. */
  chooseExtras(kind: ExtraKind, isOne?: boolean): Promise<string[]>
  /** The theme songs and backdrops a folder has now. */
  readExtras(dir: string): Promise<FoundExtras>
  /** What each picked change would do. Changes nothing. */
  previewExtras(steps: ExtraStep[]): Promise<PlannedExtra[]>
  /** Adds, renames, replaces and deletes the picked files. */
  applyExtras(steps: ExtraStep[]): Promise<ExtrasOutcome>
  uninstallInfo(): Promise<UninstallInfo>
  /** Removes the app, and its data folder too if asked, then quits. */
  uninstall(shouldDeleteData: boolean): Promise<void>
}
