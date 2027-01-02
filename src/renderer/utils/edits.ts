import { ALL_FIELDS, supports, type FieldId, type FieldValues } from '@shared/fields'
import { buildFromPattern, buildName, detectVersion, splitExt, stylesFor, withExt, withoutPartLabel, type NameStyle } from '@shared/naming'
import { baseName, parentDir, withoutIds, type MoveChoice, type MoveOptions, type MoveTarget } from '@shared/library'
import { seasonStyleOf } from '@shared/folderNames'
import { isNfoField, type NfoData, type Placement } from '@shared/nfo'
import type { SpecialHome } from '@shared/specials'
import { asWritten } from '@shared/verify'
import type { Defaults } from '@shared/defaults'
import type { ApplyItem, Match, MediaFile, MediaKind } from '@/types'

export interface FieldEdit {
  isOn: boolean
  value: string
  /** Set in the file's own panel. The folder's Fields to write doesn't change it. */
  isOwn?: boolean
}

export interface FileEdit {
  isIncluded: boolean
  /** The user checked or unchecked it, so a new match or a rescan leaves it that way. */
  isCheckPicked?: boolean
  /** The uncertain match the user said is right, as matchKey gives it. Another match is asked about again. */
  keptMatch?: string
  shouldRename: boolean
  /** New name without the extension; the file keeps its own extension. */
  rename: string
  /** Which name style built `rename`; "custom" once the user edits it by hand. */
  style: NameStyle | 'custom'
  /** The filename pattern that built `rename`, while one is in use. Set here or for the whole folder. */
  pattern?: string
  /** "Keep current filename" was picked. Kept apart from shouldRename, which is also off when a style gives the name the file already has. */
  shouldKeepName?: boolean
  /** The name was set in the file's own panel. The folder's Filenames setting doesn't change it. */
  isNameOwn?: boolean
  /** Also write a .nfo file next to the video. */
  shouldWriteNfo: boolean
  /** Defaults ask for an .nfo, but it isn't known yet whether this is a movie or an episode. The first match decides. */
  isNfoWaiting?: boolean
  /** Move into the show's folder for Jellyfin, e.g. "Show (Year)/Season 01/". */
  shouldMove: boolean
  /** Move or stay, picked for this file alone. Folder settings don't change it. Missing: same as the folder. */
  moveChoice?: MoveChoice
  /** What the folder (or Settings) says about moving. Kept so changing a folder's name never changes the answer. */
  isFolderMoving?: boolean
  /** For a special: it stays with the season it's kept in, unless Move is picked for it. From Settings > Defaults or the folder's Specials row. */
  isSpecialLeft?: boolean
  /** Where a special that's left goes when its folder moves, worked out by placeSpecials. Null: nowhere. Missing: Season 00. */
  specialHome?: SpecialHome | null
  /** The blue tip about Season 00 was dismissed. */
  isTipDismissed?: boolean
  /** Library folder picked by hand; otherwise the one above the show folder. */
  libraryRoot?: string
  /** Text after "Season 11 - " in the season folder's name, set in the folder panel. Starts as the folder's own label. */
  seasonLabel?: string
  /** The season `seasonLabel` and `isSeasonPadded` are for. Given another season number, the file leaves them behind. */
  labelSeason?: number
  /** `seasonLabel` came from Settings > Defaults, not from the folder or the user. */
  isLabelDefault?: boolean
  /** The season folder is written "Season 01" rather than "Season 1", as the folder already is. */
  isSeasonPadded?: boolean
  /** Set by hand when nothing matched, so the .nfo knows whether it's an episode or a movie. */
  kind?: MediaKind
  /** Specials only: where Jellyfin lists it among the regular episodes. Null for nowhere. */
  placement?: Placement | null
  /** The spot was picked here, which settles a .nfo that has two. */
  isSpotPicked?: boolean
  /** Every field, including ones this format can't hold (those only go in the .nfo). */
  fields: Partial<Record<FieldId, FieldEdit>>
}

/** The full new filename, extension included. */
export const finalName = (file: MediaFile, edit: FileEdit) => withExt(edit.rename, file.ext)

const differs = (file: MediaFile, name: string) => withExt(name, file.ext) !== file.name

/** A choice in the Name style list: a style, a pattern, the hand-typed name, or no rename at all. */
export type StyleChoice = NameStyle | 'custom' | 'pattern' | 'keep'

/** What the Name style list shows for this file. */
export const styleChoice = (edit: FileEdit): StyleChoice => (edit.shouldKeepName ? 'keep' : edit.pattern !== undefined ? 'pattern' : edit.style)

/** A file with its planned changes and TMDB match, which most helpers here take together. */
export interface FileContext {
  file: MediaFile
  edit: FileEdit
  match?: Match
}

/**
 * Sets a file's name style and rebuilds its new name. Fields are untouched.
 * "keep" turns renaming off but remembers the planned name, so picking a style again brings it back.
 */
export const withStyle = ({ file, edit, match, style, pattern }: FileContext & { style: StyleChoice; pattern?: string }): FileEdit => {
  if (style === 'pattern') return pattern === undefined ? edit : withPattern({ file, edit, match, pattern })
  if (style === 'keep') return { ...edit, shouldRename: false, shouldKeepName: true }
  if (style === 'custom') return { ...edit, style, pattern: undefined, shouldKeepName: false, shouldRename: differs(file, edit.rename) }
  if (!match?.naming || !stylesFor(match.naming, file.name).includes(style)) return edit
  const rename = buildName(match.naming, style)
  return { ...edit, style, rename, pattern: undefined, shouldKeepName: false, shouldRename: differs(file, rename) }
}

/** Updates the name after the user types in the box. */
export const withTypedName = ({ file, edit, name }: Omit<FileContext, 'match'> & { name: string }): FileEdit => {
  return { ...edit, rename: name, style: 'custom', pattern: undefined, shouldKeepName: false, shouldRename: differs(file, name) }
}

export type LookupState =
  | { status: 'loading' }
  /** isDismissed: "Not found on TMDB" was dismissed. A new lookup asks again. */
  | { status: 'done'; match: Match; isDismissed?: boolean }
  | { status: 'error'; error: string }

type SeasonStyle = Pick<FileEdit, 'seasonLabel' | 'isSeasonPadded' | 'labelSeason' | 'isLabelDefault'>

/**
 * The label and number style of the season folder the video is in now, when that folder is for the
 * matched season. So "Season 11 - Ninja Storm" keeps "Ninja Storm", even if TMDB names the season differently.
 */
const seasonStyleFor = (path: string, season: string | undefined): SeasonStyle => {
  const dir = parentDir(path)
  const style = dir ? seasonStyleOf(baseName(dir)) : undefined
  if (!style || !season || style.season !== Number(season)) return {}
  return { seasonLabel: style.label || undefined, isSeasonPadded: style.isPadded || undefined, labelSeason: style.season, isLabelDefault: undefined }
}

/** The season folder's name before anyone changes it: as the folder already is, or else as Defaults name new ones. */
export const startingSeasonStyle = ({ path, season, match, defaults }: { path: string; season: string | undefined; match?: Match; defaults: Defaults }): SeasonStyle => {
  const own = seasonStyleFor(path, season)
  if (own.labelSeason !== undefined) return own
  const title = defaults.hasSeasonTitle && Number(season) > 0 && season === match?.values.season ? match?.naming?.seasonTitle : undefined
  if (!title) return { seasonLabel: undefined, isSeasonPadded: undefined, labelSeason: undefined, isLabelDefault: undefined }
  return { seasonLabel: title, isSeasonPadded: undefined, labelSeason: Number(season), isLabelDefault: true }
}

/** A name in the app's own style. */
const withAutomaticName = (file: MediaFile, edit: FileEdit, match: Match): FileEdit => {
  // A file already named in one of the styles (say "With season name", from an earlier apply)
  // keeps that style, so a rescan doesn't propose renaming it back to the basic name.
  // Otherwise a filename marked DUB or SUB keeps that in its new name.
  const isMovie = match.type === 'movie'
  // Versions of a movie have their folder's ID tag in the name, which says nothing about the style.
  const current = isMovie ? withoutIds(splitExt(file.name).base) : splitExt(file.name).base
  const naming = match.naming
  // Also match names given by earlier versions of a two-part title ("Broken Spell" and "Broken Spell (Part 1)"),
  // so those files keep their style and just get the new "Broken Spell Part 1".
  const title = naming?.episodeTitle
  const earlierTitles = title && title !== withoutPartLabel(title) ? [withoutPartLabel(title), title.replace(/ (Part \d+)$/, ' ($1)')] : []
  const namings = naming ? [naming, ...earlierTitles.map((t) => ({ ...naming, episodeTitle: t }))] : []
  const style: NameStyle =
    (naming && stylesFor(naming, file.name).find((s) => namings.some((n) => buildName(n, s) === current))) ??
    detectVersion(file.name) ??
    'basic'
  const rename = naming ? buildName(naming, style) : splitExt(match.rename ?? file.name).base
  return { ...edit, rename, style: naming ? style : 'custom', pattern: undefined, shouldKeepName: false, shouldRename: differs(file, rename) }
}

/** The name a file starts with: kept, from the default pattern, or in the app's own style. */
export const withDefaultName = ({ file, edit, match, defaults }: FileContext & { defaults: Defaults }): FileEdit => {
  if (!match) return edit
  const automatic = withAutomaticName(file, edit, match)
  if (!defaults.isRenaming) return withStyle({ file, edit: automatic, match, style: 'keep' })
  return defaults.pattern.trim() ? withPattern({ file, edit: automatic, match, pattern: defaults.pattern }) : automatic
}

/** Tells one match from another: the movie, or the show with its season and episode. */
export const matchKey = ({ type, id, values }: Match): string => [type, id, values.season, values.episode].join(':')

/** What a file starts with after a fresh match, going by Settings > Defaults. */
export const editFromMatch = ({ file, match, defaults }: { file: MediaFile; match: Match; defaults: Defaults }): FileEdit => {
  const fields: FileEdit['fields'] = {}
  for (const id of ALL_FIELDS) {
    const value = match.values[id] ?? ''
    // Empty a field the match clears, but only if the file has something in it.
    const shouldClear = value === '' && !!match.clear?.includes(id) && !!file.current[id]
    fields[id] = { isOn: value !== '' || shouldClear, value }
  }
  // Only for videos without an .nfo: one that's there may have been edited by hand.
  const wantsNfo = defaults.hasNfo && !file.hasNfo
  const isKindKnown = !!match.type || file.parsed.kind !== 'unknown'
  const edit: FileEdit = {
    // Only sure matches start checked. An uncertain one is checked by the user once it looks right.
    isIncluded: match.confidence === 'high',
    shouldRename: false,
    rename: '',
    style: 'custom',
    shouldWriteNfo: wantsNfo && isKindKnown,
    isNfoWaiting: (wantsNfo && !isKindKnown) || undefined,
    shouldMove: false,
    isSpecialLeft: defaults.isLeavingSpecials || undefined,
    ...startingSeasonStyle({ path: file.path, season: match.values.season, match, defaults }),
    // A spot already in the .nfo may have been picked by hand, so it stays over the suggested one.
    placement: match.values.season === '0' ? (file.nfoPlacement ?? match.placement ?? null) : undefined,
    fields,
  }
  return withDefaultName({ file, edit, match, defaults })
}

/** A field left unticked although there was something to write: the user (or the folder) said no to it. */
const isDeclined = (f: FieldEdit | undefined): boolean => !!f && !f.isOn && (f.isOwn || f.value.trim() !== '')

/**
 * Carries the choices made for a file over to a new match or a rescan: whether it's checked, how it's
 * named, which fields are left out, and where it goes. The values themselves come from the new match,
 * so a name or value typed by hand for the old one is dropped.
 */
export const withEarlierChoices = ({ file, edit, match, earlier }: FileContext & { earlier: FileEdit }): FileEdit => {
  let next: FileEdit = { ...edit, shouldWriteNfo: earlier.isNfoWaiting ? edit.shouldWriteNfo : earlier.shouldWriteNfo, libraryRoot: earlier.libraryRoot, isFolderMoving: earlier.isFolderMoving, isSpecialLeft: earlier.isSpecialLeft, keptMatch: earlier.keptMatch }
  if (earlier.isCheckPicked) next = { ...next, isIncluded: earlier.isIncluded, isCheckPicked: true }
  const style = styleChoice(earlier)
  const isPicked = (s: StyleChoice) => s === 'keep' || s === 'pattern'
  // When Defaults picked the new name, a style chosen over it since still wins.
  if (isPicked(style) || (style !== 'custom' && (earlier.isNameOwn || isPicked(styleChoice(next))))) {
    next = { ...withStyle({ file, edit: next, match, style, pattern: earlier.pattern }), isNameOwn: earlier.isNameOwn }
  }
  const fields = { ...next.fields }
  for (const id of ALL_FIELDS) {
    const f = fields[id]
    const before = earlier.fields[id]
    if (f && before) fields[id] = { ...f, isOn: (f.isOn || before.isOn) && !isDeclined(before) && fieldWorthTicking({ file, edit: next, match, id }), isOwn: before.isOwn }
  }
  return { ...next, fields }
}

/**
 * A file's edit once it has been applied and read again. Everything the user set stays; what was
 * done isn't done twice. The season folder's label comes from the folder it's in now.
 */
export const afterApplying = ({ file, edit, match, isNfoWritten }: FileContext & { isNfoWritten: boolean }): FileEdit => ({
  ...edit,
  ...seasonStyleFor(file.path, seasonOf(edit, match)),
  shouldRename: !edit.shouldKeepName && differs(file, edit.rename),
  shouldWriteNfo: edit.shouldWriteNfo && !isNfoWritten,
  // It settled the .nfo as it was. One that gets two spots again later is asked about again.
  isSpotPicked: undefined,
})

/** Lets a file go by its folder again, starting from what another file there (`sibling`) does. */
export const followFolderName = ({ file, edit, match, sibling }: FileContext & { sibling?: FileEdit }): FileEdit => {
  const style = sibling && styleChoice(sibling)
  const next = style && style !== 'custom' ? withStyle({ file, edit, match, style, pattern: sibling.pattern }) : edit
  return { ...next, isNameOwn: undefined }
}

/** The same for the fields to write. Without another file to copy, every field with a value is written. */
export const followFolderFields = ({ file, edit, match, sibling }: FileContext & { sibling?: FileEdit }): FileEdit => {
  const isWanted = (id: FieldId) => !sibling || !isDeclined(sibling.fields[id])
  const fields = { ...edit.fields }
  for (const id of ALL_FIELDS) {
    const f = fields[id]
    if (f?.isOwn) fields[id] = { value: f.value, isOn: isWanted(id) && fieldWorthTicking({ file, edit, match, id }) }
  }
  return { ...edit, fields }
}

/**
 * What goes in the .nfo: a ticked field's new value (empty removes the tag),
 * otherwise what the file already has. Fields with neither leave the .nfo's tag alone.
 */
export const nfoValues = (file: MediaFile, edit: FileEdit): FieldValues => {
  const values: FieldValues = {}
  for (const id of ALL_FIELDS) {
    const f = edit.fields[id]
    if (f?.isOn) values[id] = f.value.trim()
    else if (file.current[id]?.trim()) values[id] = file.current[id]!.trim()
  }
  return values
}

/** Episode or movie, for the .nfo: the match decides, then the user's pick, then the filename. */
export const nfoKind = ({ file, edit, match }: FileContext): MediaKind | undefined => {
  return match?.type ?? edit.kind ?? (file.parsed.kind === 'unknown' ? undefined : file.parsed.kind)
}

/** "S06 E01", for showing a number to the user. */
export const episodeCode = (season: string | number, episode: string | number): string =>
  `S${String(season).padStart(2, '0')} E${String(episode).padStart(2, '0')}`

/** Whether a field can be written for this file: into the video itself, or into its .nfo. */
export const canWriteField = (file: MediaFile, edit: FileEdit | undefined, id: FieldId): boolean =>
  supports(file.container, id) || (!!edit?.shouldWriteNfo && isNfoField(id))

/** "06" and "6" are the same season or episode. */
const plainNumber = (value: string): string => value.trim().replace(/^0+(?=\d)/, '')

/** The season this file will be tagged with: a ticked Season field wins over the match. */
export const seasonOf = (edit: FileEdit, match?: Match): string | undefined => {
  const f = edit.fields.season
  return f?.isOn ? plainNumber(f.value) : match?.values.season
}

/**
 * The match's IDs belong to the episode it found. Once Season or Episode is changed by hand,
 * they point at a different episode, so the .nfo drops them (and the air date), old ones in an existing .nfo included.
 */
export const idsApply = (edit: FileEdit, match?: Match): boolean => {
  if (match?.type !== 'tv') return true
  return seasonOf(edit, match) === match.values.season && episodeOf(edit, match) === match.values.episode
}

/** The episode number this file will be tagged with: a ticked Episode field wins over the match. */
export const episodeOf = (edit: FileEdit, match?: Match): string | undefined => {
  const f = edit.fields.episode
  return f?.isOn ? plainNumber(f.value) : match?.values.episode
}

/** Everything the .nfo is built from. Undefined when it isn't known whether this is a movie or an episode. */
export const nfoData = ({ file, edit, match }: FileContext): NfoData | undefined => {
  const kind = nfoKind({ file, edit, match })
  if (!kind) return undefined
  const isSameVideo = idsApply(edit, match)
  const values = nfoValues(file, edit)
  // A year changed by hand wins: a full date from another year would contradict it.
  const isDateRight = !!match?.date && (!values.year || match.date.startsWith(values.year))
  return {
    kind,
    values,
    ids: isSameVideo ? (match?.ids ?? {}) : null,
    date: !isSameVideo ? null : isDateRight ? match!.date : undefined,
    placement: kind === 'tv' ? placementOf(edit, match) : undefined,
  }
}

/**
 * The placement the .nfo gets. Specials use the picked spot. A regular episode is listed by its
 * own numbers, so any placement tags left in its .nfo are removed. Unknown season: left alone.
 */
export const placementOf = (edit: FileEdit, match?: Match): Placement | null | undefined => {
  const season = seasonOf(edit, match)
  if (season === '0') return edit.placement
  return season ? null : undefined
}

/** Where the video's show folder is worked out from. Undefined until it's matched to a TMDB show or movie. */
export const moveTarget = ({ edit, match, opts }: Omit<FileContext, 'file'> & { opts?: MoveOptions }): MoveTarget | undefined => {
  if (!match?.naming || !match.type) return undefined
  const s = match.type === 'tv' ? seasonOf(edit, match) : undefined
  // An emptied Season box is no season at all. Number('') is 0, which would mean Specials.
  const season = match.type === 'tv' ? (s ? Number(s) : NaN) : undefined
  // The season title belongs to the matched season; a season typed by hand has none.
  const seasonTitle = s === match.values.season ? match.naming.seasonTitle : undefined
  const ownStyle = edit.labelSeason === season ? { seasonLabel: edit.seasonLabel, isLabelDefault: edit.isLabelDefault, isSeasonPadded: edit.isSeasonPadded } : {}
  const seasonStyle = { seasonWord: match.naming.seasonWord, ...ownStyle }
  const target: MoveTarget = { kind: match.type, base: match.naming.base, tmdbId: match.id, season, seasonTitle, ...seasonStyle, root: edit.libraryRoot, ...opts }
  if (season !== 0 || edit.specialHome === undefined || edit.moveChoice === 'move') return target
  // Left with its season: it goes where that season's episodes go, or nowhere.
  return edit.specialHome ? { ...target, ...edit.specialHome } : undefined
}

/** Where the video belongs by its own number: Season 00 for a special, also one that's left with its season. */
export const ownMoveTarget = ({ edit, match, opts }: Omit<FileContext, 'file'> & { opts?: MoveOptions }): MoveTarget | undefined =>
  moveTarget({ edit: { ...edit, specialHome: undefined }, match, opts })

/** Sets the new name from a filename pattern. Files without a TMDB match are left as they are. */
export const withPattern = ({ file, edit, match, pattern }: FileContext & { pattern: string }): FileEdit => {
  if (!match?.naming) return edit
  const rename = buildFromPattern(match.naming, pattern)
  // A pattern being typed that makes no name yet keeps the last one.
  if (!rename) return { ...edit, pattern }
  return { ...edit, rename, pattern, style: 'custom', shouldKeepName: false, shouldRename: differs(file, rename) }
}

/** Whether a field would really change something when ticked: it has a value, or it clears an old one. */
export const fieldWorthTicking = ({ file, edit, match, id }: FileContext & { id: FieldId }) =>
  (edit.fields[id]?.value.trim() ?? '') !== '' || (!!match?.clear?.includes(id) && !!file.current[id])

/** Ticks or unticks one field. Ticking skips a field with nothing to write, as Check all does. */
export const withFieldOn = ({ file, edit, match, id, isOn }: FileContext & { id: FieldId; isOn: boolean }): FileEdit => {
  const f = edit.fields[id]
  if (!f) return edit
  return { ...edit, fields: { ...edit.fields, [id]: { ...f, isOn: isOn && fieldWorthTicking({ file, edit, match, id }) } } }
}

/** A ticked field the file can hold, with a value different from what the file has now (spacing aside). */
const isFieldChange = (file: MediaFile, id: FieldId, f: FieldEdit | undefined): boolean =>
  !!f?.isOn && supports(file.container, id) && asWritten(id, f.value) !== asWritten(id, file.current[id] ?? '')

export const toApplyItem = ({ file, edit, match, opts }: FileContext & { opts?: MoveOptions }): ApplyItem => {
  // Only fields that change: a video whose tags already match isn't rewritten at all
  // (rewriting copies the whole file, which is slow on a network drive). Same rule as changeCount.
  const fields: ApplyItem['fields'] = {}
  for (const [id, f] of Object.entries(edit.fields) as [FieldId, FieldEdit][]) {
    if (isFieldChange(file, id, f)) fields[id] = f.value
  }
  return {
    path: file.path,
    kind: match?.type,
    newName: edit.shouldRename && edit.rename.trim() ? finalName(file, edit) : undefined,
    fields,
    nfo: edit.shouldWriteNfo ? nfoData({ file, edit, match }) : undefined,
    hasNfo: file.hasNfo,
    move: edit.shouldMove ? moveTarget({ edit, match, opts }) : undefined,
  }
}

/** Number of changes an edit would make, for the confirm screen. */
export const changeCount = (file: MediaFile, edit: FileEdit): { hasRename: boolean; fields: number; hasNfo: boolean; hasMove: boolean } => {
  const fields = (Object.entries(edit.fields) as [FieldId, FieldEdit | undefined][]).filter(([id, f]) => isFieldChange(file, id, f)).length
  return { hasRename: edit.shouldRename && !!edit.rename.trim() && differs(file, edit.rename), fields, hasNfo: edit.shouldWriteNfo, hasMove: edit.shouldMove }
}

/**
 * A part of a multi-part episode that Jellyfin will still list with TMDB's "(1)": the .nfo isn't being
 * written, and the one next to it (if any) still has a "(N)" title or no title at all.
 */
export const needsPartNfo = ({ file, edit, match }: FileContext): boolean =>
  !!match?.naming?.part && !edit.shouldWriteNfo && !hasCleanNfoTitle(file)

/** A special whose .nfo lists it both after a season and before one, with neither picked yet. */
export const hasOpenSpotConflict = ({ file, edit, match }: FileContext): boolean =>
  !!file.nfoSpotConflict && !edit.isSpotPicked && seasonOf(edit, match) === '0'

/** Keeps one of the two spots, and has the .nfo written so the other goes. */
export const withFirstSpot = (file: MediaFile, edit: FileEdit): FileEdit =>
  file.nfoSpotConflict ? { ...edit, placement: file.nfoSpotConflict[0], isSpotPicked: true, shouldWriteNfo: true } : edit

/** The video already has an .nfo whose title has no "(1)"-style part marker. */
export const hasCleanNfoTitle = (file: MediaFile): boolean => !!file.nfoTitle && !/\(\d+\)\s*$/.test(file.nfoTitle)

/** Whether applying would do anything to this file. Files with nothing to change are left alone, not rewritten. */
export const hasChanges = (file: MediaFile, edit: FileEdit): boolean => {
  const c = changeCount(file, edit)
  return c.hasRename || c.fields > 0 || c.hasNfo || c.hasMove
}
