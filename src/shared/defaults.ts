// Settings > Defaults: what every folder and file starts with. The panels can still change any of it
// for the folder or file that's open, and Settings itself never changes a file.

import { DEFAULT_SHOW_PATTERN, showPatternFor, showPatternParts } from './library.ts'

export interface Defaults {
  /** Move starts picked for every folder with videos out of place. */
  isMoving: boolean
  /** How new show folders are named, e.g. "{series} ({year}) {id}". */
  showPattern: string
  /** New season folders get TMDB's name for the season after the number: "Season 11 - Ninja Storm". */
  hasSeasonTitle: boolean
  /** "Let me decide": specials stay with the season they're kept in, instead of going to Season 00. */
  isLeavingSpecials: boolean
  isRenaming: boolean
  /** The filename pattern. Empty: the app's own style, or the one a file is already named in. */
  pattern: string
  /** Write an .nfo for videos that don't have one. */
  hasNfo: boolean
}

/** What the app comes with, and what Reset to defaults goes back to. */
export const FIRST_DEFAULTS: Defaults = {
  isMoving: false,
  showPattern: DEFAULT_SHOW_PATTERN,
  hasSeasonTitle: false,
  isLeavingSpecials: false,
  isRenaming: true,
  pattern: '',
  hasNfo: false,
}

export type ShowMode = 'name' | 'year' | 'id' | 'both'

export const SHOW_MODES: { id: ShowMode; label: string }[] = [
  { id: 'name', label: 'Name' },
  { id: 'year', label: '+ Year' },
  { id: 'id', label: '+ ID' },
  { id: 'both', label: 'Both' },
]

export const showModeOf = (pattern: string): ShowMode => {
  const { hasYear, hasId } = showPatternParts(pattern)
  return hasYear && hasId ? 'both' : hasYear ? 'year' : hasId ? 'id' : 'name'
}

export const showPatternOf = (mode: ShowMode): string => showPatternFor({ hasYear: mode === 'year' || mode === 'both', hasId: mode === 'id' || mode === 'both' })

const parse = (text: string | null | undefined): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(text ?? '{}')
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

interface SavedText {
  defaults?: string | null
  /** Where versions before Defaults kept the show folder's name and the Folder moves setting. */
  folderNaming?: string | null
  organizeFolders?: string | null
}

/** Reads what was saved. Anything missing or unreadable is as it was before there were defaults. */
export const readDefaults = ({ defaults, folderNaming, organizeFolders }: SavedText): Defaults => {
  const saved = parse(defaults)
  const pick = <K extends keyof Defaults>(key: K, fallback: Defaults[K]): Defaults[K] => (typeof saved[key] === typeof FIRST_DEFAULTS[key] ? (saved[key] as Defaults[K]) : fallback)
  const earlierPattern = parse(folderNaming).showPattern
  const showPattern = pick('showPattern', typeof earlierPattern === 'string' && earlierPattern ? earlierPattern : DEFAULT_SHOW_PATTERN)
  return {
    isMoving: pick('isMoving', organizeFolders === 'true'),
    // Older versions let this pattern be typed freely; only its year and ID parts carry over.
    showPattern: showPatternFor(showPatternParts(showPattern)),
    hasSeasonTitle: pick('hasSeasonTitle', false),
    isLeavingSpecials: pick('isLeavingSpecials', false),
    isRenaming: pick('isRenaming', true),
    pattern: pick('pattern', ''),
    hasNfo: pick('hasNfo', false),
  }
}

export interface DefaultChange {
  name: string
  from: string
  to: string
}

/** Each default as the user reads it in Settings. */
const describe = (d: Defaults): [name: string, value: string][] => [
  ['Videos in the wrong folder', d.isMoving ? 'Move them' : 'Leave them'],
  ['Show folder name', SHOW_MODES.find((m) => m.id === showModeOf(d.showPattern))!.label],
  ['Season folder name', d.hasSeasonTitle ? 'Number + title' : 'Number'],
  ['Specials', d.isLeavingSpecials ? 'Let me decide' : 'Season 00'],
  ['Filenames', d.isRenaming ? 'Rename' : 'Keep'],
  ['Filename pattern', d.pattern.trim() || 'Automatic'],
  ['.nfo file', d.hasNfo ? 'Write' : "Don't write"],
]

/** What's different between two sets of defaults, one entry per setting. */
export const defaultChanges = (before: Defaults, after: Defaults): DefaultChange[] => {
  const now = describe(after)
  return describe(before).flatMap(([name, from], i) => {
    const to = now[i][1]
    return from === to ? [] : [{ name, from, to }]
  })
}
