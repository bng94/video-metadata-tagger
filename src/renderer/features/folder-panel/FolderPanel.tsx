// The right-hand panel for a whole folder, in the order things are applied: the match, the folder
// layout Jellyfin expects (plus theme music and backdrops), then the filenames and the fields to write.
// Everything here only changes the checked files in this folder, and nothing is written until
// Review and apply, same as for single files.

import { useEffect, useState, type ReactNode } from 'react'
import { showModeOf, showPatternOf, type ShowMode } from '@shared/defaults'
import { FIELD_GROUPS, type FieldId } from '@shared/fields'
import { seasonStyleOf } from '@shared/folderNames'
import { baseName, cleanSeasonLabel, idTag, libraryRootOf, parentDir, inPlace, seasonFolderName, showFolderName, withSeparator, type MoveOptions } from '@shared/library'
import { DEFAULT_PATTERN, PATTERN_PRESETS, PATTERN_TOKENS } from '@shared/naming'
import type { Extras, FolderMovePlan, FolderMoveRequest, Match, MediaFile } from '@/types'
import { canWriteField, changeCount, fieldWorthTicking, finalName, moveTarget, needsPartNfo, nfoKind, seasonOf, withFieldOn, withPattern, withStyle, type FileEdit, type LookupState } from '@utils/edits'
import { folderMovePlaces, folderStatus, isSameFolder, movePlaces, withFolderMove } from '@utils/folders'
import { isStraySpecial } from '@utils/specials'
import ClearableInput from '@components/ui/ClearableInput'
import Labeled from '@components/ui/Labeled'
import MoveTable, { type MoveRow } from '@components/ui/MoveTable'
import PreviewTable from '@components/ui/PreviewTable'
import Segmented from '@components/ui/Segmented'
import SettingRow from '@components/ui/SettingRow'
import ViewButton from '@components/ui/ViewButton'
import type { Problem } from '@shared/problems'
import ChangeSummary from './ChangeSummary'
import FolderProblems from './FolderProblems'
import PatternField, { PATTERN_KEY } from './PatternField'

interface FolderPanelProps {
  dir: string
  files: MediaFile[]
  lookups: Record<string, LookupState>
  edits: Record<string, FileEdit>
  locked: Set<string>
  moveOpts: MoveOptions
  onMoveOpts: (opts: MoveOptions) => void
  /** The filename pattern this folder started with, if Settings > Defaults had one. */
  startingPattern: string
  /** Files that need review, by path. */
  problems: Map<string, Problem>
  onOpenFile: (path: string) => void
  extras?: Extras
  onExtras: (extras: Extras | undefined) => void
  /** Changes the edits of these files. */
  onUpdate: (paths: string[], change: (file: MediaFile, edit: FileEdit, match?: Match) => FileEdit) => void
  /** Ticks or unticks one file in the move table. */
  onMoving: (path: string, isMoving: boolean) => void
  /** Drops these files' own Move choice, so they do what the folder does. */
  onFollowFolder: (paths: string[]) => void
  /** Leaves these specials with their season, or places them in Season 00. */
  onSpecials: (paths: string[], isLeft: boolean) => void
  onChangeMatch: () => void
}

type MoveMode = 'off' | 'move'
type NameMode = 'keep' | 'rename'
type FieldMode = 'none' | 'all' | 'pick'
/** "mixed" picks neither button: the files don't all have the same answer. */
type SpecialsMode = 'leave' | 'season00' | 'mixed'
type NfoMode = 'skip' | 'write' | 'mixed'

/** Rows a table shows before "Show all". */
const TABLE_LIMIT = 5

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const FolderPanel = (props: FolderPanelProps) => {
  const { dir, files, lookups, edits, locked, moveOpts, extras, onUpdate, startingPattern } = props
  const matchOf = (f: MediaFile) => {
    const l = lookups[f.path]
    return l?.status === 'done' ? l.match : undefined
  }
  const usable = files.filter((f) => edits[f.path] && !locked.has(f.path))
  // Folder-wide changes go to the checked files only, like "Use for N checked" on a single file.
  const targets = usable.filter((f) => edits[f.path].isIncluded)
  const paths = targets.map((f) => f.path)
  const unlocked = files.filter((f) => !locked.has(f.path)).length
  // Parts of two-part episodes that would still show TMDB's "(1)" in Jellyfin.
  // Files whose .nfo already has the clean title don't count.
  const parts = targets.filter((f) => needsPartNfo({ file: f, edit: edits[f.path], match: matchOf(f) }))
  const matched = files.filter((f) => matchOf(f) && matchOf(f)!.confidence !== 'none')

  // ---- Match summary: usually one show, sometimes a mix ----
  const shows = new Map<string, { label: string; seasons: Set<string>; count: number }>()
  for (const f of matched) {
    const m = matchOf(f)!
    const key = `${m.type}:${m.id ?? m.label}`
    const s = shows.get(key) ?? { label: m.naming?.base ?? m.label, seasons: new Set(), count: 0 }
    const season = m.type === 'tv' && edits[f.path] ? seasonOf(edits[f.path], m) : undefined
    if (season) s.seasons.add(season)
    s.count++
    shows.set(key, s)
  }

  // ---- Filename pattern ----
  // The one in use here, else the one it started with, else the last one typed.
  const [pattern, setPattern] = useState(
    () => targets.map((f) => edits[f.path].pattern).find((p) => p?.trim()) ?? (startingPattern.trim() || (localStorage.getItem(PATTERN_KEY) ?? DEFAULT_PATTERN)),
  )
  useEffect(() => localStorage.setItem(PATTERN_KEY, pattern), [pattern])
  // Files named in their own panel keep that name, whatever is picked here.
  const nameTargets = targets.filter((f) => !edits[f.path].isNameOwn)
  const ownNames = targets.length - nameTargets.length
  const named = nameTargets.filter((f) => matchOf(f)?.naming).length
  const keeping = nameTargets.filter((f) => edits[f.path].shouldKeepName).length
  const isAllKept = nameTargets.length > 0 && keeping === nameTargets.length
  /** The names below come from this pattern. Until it's used, each file has its own Name style. */
  const isPatternUsed = nameTargets.every((f) => !matchOf(f)?.naming || edits[f.path].shouldKeepName || edits[f.path].pattern === pattern)

  // ---- Fields: which fields to write for every checked file ----
  const fieldRows = FIELD_GROUPS.flatMap((g) => g.fields).filter(({ id }) => targets.some((f) => canWriteField(f, edits[f.path], id)))
  const fieldState = (id: FieldId) => {
    const isWorth = (f: MediaFile) => fieldWorthTicking({ file: f, edit: edits[f.path], match: matchOf(f), id })
    const isOn = (f: MediaFile) => !!edits[f.path].fields[id]?.isOn
    // Files with their own answer for this field don't go by the tick here.
    const following = targets.filter((f) => !edits[f.path].fields[id]?.isOwn)
    return {
      worth: following.filter(isWorth).length,
      on: following.filter(isOn).length,
      worthAll: targets.filter(isWorth).length,
      onAll: targets.filter(isOn).length,
    }
  }
  const ownFields = targets.filter((f) => Object.values(edits[f.path].fields).some((x) => x?.isOwn)).length
  /** Ticks a field for a file, unless the file's own panel already decided it. */
  const withFolderField = (args: Parameters<typeof withFieldOn>[0]): FileEdit => (args.edit.fields[args.id]?.isOwn ? args.edit : withFieldOn(args))
  const setField = (id: FieldId, isOn: boolean) => onUpdate(paths, (f, e, m) => withFolderField({ file: f, edit: e, match: m, id, isOn }))
  const setAllFields = (isOn: boolean) =>
    onUpdate(paths, (f, e, m) => fieldRows.reduce((acc, { id }) => withFolderField({ file: f, edit: acc, match: m, id, isOn }), e))

  // ---- Folder layout ----
  const placeable = targets.filter((f) => moveTarget({ edit: edits[f.path], match: matchOf(f), opts: moveOpts }))
  // Files set to stay in their own panel are left out of everything here, the preview included.
  const movable = placeable.filter((f) => edits[f.path].moveChoice !== 'stay')
  /** What the layout is worked out from. When every file is set to stay it still shows where they'd go. */
  const laidOut = movable.length ? movable : placeable
  const status = folderStatus({ group: files, lookups, edits, opts: moveOpts })?.status
  /** Works out again whether a file is in place after a folder's name or library changes. Move or Don't move stays as picked. */
  const withSameAnswer = (f: MediaFile, e: FileEdit, m: Match | undefined) => withFolderMove({ path: f.path, edit: e, match: m, opts: moveOpts })
  const targetOf = (f: MediaFile) => moveTarget({ edit: edits[f.path], match: matchOf(f), opts: moveOpts })
  const first = laidOut[0]
  const firstTarget = first ? targetOf(first) : undefined
  const isTv = firstTarget?.kind === 'tv'
  const seasonNumbers = new Set(laidOut.map((f) => targetOf(f)?.season).filter((n) => n !== undefined && !Number.isNaN(n)))
  const isOneSeason = isTv && seasonNumbers.size === 1

  // Whether the folder can move as one: asked of the main process, which can see what's on disk.
  const plan = useMovePlan({ dir, items: laidOut.map((f) => ({ path: f.path, move: targetOf(f)! })) })
  // Files set to stay aren't part of that plan, so where they'd go is asked with them in it.
  const fullPlan = useMovePlan({ dir, items: placeable.map((f) => ({ path: f.path, move: targetOf(f)! })) })
  const destDir = plan?.to
  const showDir = plan?.showDir ?? (destDir && isTv ? parentDir(destDir) : destDir)
  const libraryRoot = first ? edits[first.path].libraryRoot : undefined
  // The folder above the show folder. Until the plan is back (or when it can't be made), the folder
  // the user picked or the one worked out from where the videos are now.
  const library = showDir ? parentDir(showDir) : (libraryRoot ?? (first ? libraryRootOf(first.path, firstTarget) : undefined))
  const seasonName = isOneSeason && firstTarget ? seasonFolderName(firstTarget) : undefined
  // Season folder: "Season 11" is fixed so Jellyfin reads it; the label after it is the user's.
  const seasonLabel = firstTarget?.seasonLabel ?? ''
  const isLabelFromFolder = !!first && !!seasonLabel && seasonStyleOf(baseName(parentDir(first.path) ?? ''))?.label === seasonLabel
  const seasonPrefix = firstTarget ? seasonFolderName({ ...firstTarget, seasonLabel: '' }) : 'Season'
  const tmdbTitle = firstTarget?.seasonTitle
  const withLabel = (e: FileEdit, m: Match | undefined, label: string): FileEdit => {
    const labelSeason = Number(seasonOf(e, m))
    return { ...e, seasonLabel: label, isLabelDefault: undefined, labelSeason, isSeasonPadded: e.labelSeason === labelSeason ? e.isSeasonPadded : undefined }
  }
  const setSeasonLabel = (label: string) =>
    onUpdate(
      // A special going along keeps its own Season 00 name for later.
      laidOut.filter((f) => Number(seasonOf(edits[f.path], matchOf(f))) === firstTarget?.season).map((f) => f.path),
      (f, e, m) => withSameAnswer(f, withLabel(e, m, label), m),
    )
  // What the show folder pattern makes, for the line under the box (an existing show folder is still reused).
  const sampleShow = firstTarget ? showFolderName(firstTarget) : undefined

  // Show folder: the series name, with the year and the ID tag as options.
  const year = firstTarget?.base.match(/\((\d{4})\)$/)?.[1]
  const existingShow = showDir && sampleShow && baseName(showDir).toLowerCase() !== sampleShow.toLowerCase() && !plan?.isNewShowFolder ? baseName(showDir) : undefined

  const groups = plan?.groups ?? []

  // ---- Folder layout rows ----
  const chooseLibrary = async () => {
    const picked = await window.api.chooseFolder(library)
    if (picked) onUpdate(paths, (f, x, m) => withSameAnswer(f, { ...x, libraryRoot: picked }, m))
  }
  const setLibraryMode = (mode: 'auto' | 'picked') =>
    mode === 'auto' ? onUpdate(paths, (f, x, m) => withSameAnswer(f, { ...x, libraryRoot: undefined }, m)) : void chooseLibrary()
  const showMode = showModeOf(moveOpts.showPattern)
  const setShowMode = (mode: ShowMode) => props.onMoveOpts({ ...moveOpts, showPattern: showPatternOf(mode) })
  const [isLabelOpen, setIsLabelOpen] = useState(false)
  const labelMode = seasonLabel || isLabelOpen ? 'label' : 'number'
  const setLabelMode = (mode: 'number' | 'label') => {
    setIsLabelOpen(mode === 'label')
    if (mode === 'number') setSeasonLabel('')
  }

  // ---- Move: this folder and its subfolders, or nothing ----
  const destOf = (path: string) => [...groups, ...(fullPlan?.groups ?? [])].find((g) => g.paths.includes(path))?.to
  /** Videos that belong in another folder, the ones set to stay included. */
  const outOfPlace = placeable.filter((f) => !inPlace(f.path, targetOf(f)!) && !isSameFolder(destOf(f.path), parentDir(f.path)))
  const isMoveOn = outOfPlace.some((f) => !edits[f.path].moveChoice && edits[f.path].isFolderMoving)
  /** Specials left with their season only go along with a folder that moves, so until then they aren't listed. */
  const isGoingAlong = (f: MediaFile) => edits[f.path].specialHome !== undefined && edits[f.path].moveChoice !== 'move'
  const misplaced = outOfPlace.filter((f) => isMoveOn || !isGoingAlong(f))
  const moving = misplaced.filter((f) => edits[f.path].shouldMove)
  /** The ones with an answer of their own, from this table or their own panel. The rest do what this panel says. */
  const ownMoves = misplaced.filter((f) => edits[f.path].moveChoice)
  const following = misplaced.filter((f) => !edits[f.path].moveChoice)
  const moveMode: MoveMode = (following.length ? following : misplaced).some((f) => edits[f.path].isFolderMoving) ? 'move' : 'off'
  /** Picks Move for this folder's videos that need it, or unpicks all of them. */
  const setMoveMode = (mode: MoveMode) =>
    onUpdate(
      // Files with their own Move choice keep it; they only remember the folder's answer for "Same as folder".
      paths,
      (f, x, m) => withFolderMove({ path: f.path, edit: x, match: m, opts: moveOpts, isFolderMoving: mode === 'move' }),
    )
  const inSubfolders = files.filter((f) => parentDir(f.path) !== dir).length
  /** The folder moves as one, so it's one row. A file with its own answer means the files are listed instead. */
  const isWholeFolder = !!plan?.isWholeFolder && !!destDir && misplaced.length > 0 && !ownMoves.length
  const moveRows: MoveRow[] =
    isWholeFolder && destDir
      ? [{ key: dir, name: baseName(dir), ...folderMovePlaces(dir, destDir) }]
      : misplaced.map((f) => {
          const to = destOf(f.path)
          const from = parentDir(f.path) ?? ''
          const isOn = edits[f.path].shouldMove
          const places = to ? movePlaces({ from, to, isTv: targetOf(f)?.kind === 'tv' }) : { from: baseName(from), to: '…' }
          return { key: f.path, name: f.name, from: places.from, to: isOn ? places.to : `Stays (would be ${places.to})`, isOn }
        })

  // ---- Specials: left with their season, or placed in Season 00 ----
  const specials = targets.filter((f) => isStraySpecial({ path: f.path, edit: edits[f.path], match: matchOf(f), opts: moveOpts }))
  const leftCount = specials.filter((f) => edits[f.path].isSpecialLeft).length
  const specialsMode: SpecialsMode = leftCount === specials.length ? 'leave' : leftCount ? 'mixed' : 'season00'
  const specialsDetail =
    specialsMode === 'leave'
      ? `${plural(specials.length, 'special')} ${specials.length === 1 ? 'stays with its' : 'stay with their'} season. To place just one, open it and pick Move.`
      : specialsMode === 'mixed'
        ? `${leftCount} of ${plural(specials.length, 'special')} ${leftCount === 1 ? 'stays with its' : 'stay with their'} season. The rest belong in Season 00.`
        : `${plural(specials.length, 'special')} ${specials.length === 1 ? 'belongs' : 'belong'} in Season 00.${specials.some((f) => edits[f.path].shouldMove) ? '' : ' Pick Move above to put them there.'}`

  // ---- .nfo: for every checked file it can be written for ----
  const nfoTargets = targets.filter((f) => nfoKind({ file: f, edit: edits[f.path], match: matchOf(f) }))
  const nfoOn = nfoTargets.filter((f) => edits[f.path].shouldWriteNfo)
  const nfoMode: NfoMode = !nfoOn.length ? 'skip' : nfoOn.length === nfoTargets.length ? 'write' : 'mixed'
  const nfoUpdates = nfoOn.filter((f) => f.hasNfo).length
  const nfoCreates = nfoOn.length - nfoUpdates
  const nfoDetail = nfoOn.length
    ? `${[nfoCreates && `Creates ${nfoCreates}`, nfoUpdates && `updates ${nfoUpdates}`].filter(Boolean).join(', ').replace(/^u/, 'U')}, of ${plural(targets.length, 'file')}. Read by Jellyfin and Kodi.`
    : 'None are written. Jellyfin and Kodi read their details from them.'

  // ---- Filenames: keep them, or rename with a pattern ----
  const nameMode: NameMode = isAllKept ? 'keep' : 'rename'
  const namePaths = nameTargets.map((f) => f.path)
  const usePattern = (next: string) => onUpdate(namePaths, (f, e, m) => withPattern({ file: f, edit: e, match: m, pattern: next }))
  const setNameMode = (mode: NameMode) =>
    mode === 'keep' ? onUpdate(namePaths, (f, e, m) => withStyle({ file: f, edit: e, match: m, style: 'keep' })) : usePattern(pattern)
  /** Editing the pattern renames the checked files right away, so the examples below are the real new names. */
  const changePattern = (next: string) => {
    setPattern(next)
    if (next.trim()) usePattern(next)
  }

  // ---- Fields: none, all, or picked one by one ----
  const fieldStates = fieldRows.map(({ id, label }) => ({ id, label, ...fieldState(id) }))
  const writing = fieldStates.filter((r) => r.onAll > 0)
  const isAnyFollowing = fieldStates.some((r) => r.worth > 0)
  const isAllWritten = fieldStates.some((r) => r.worth > 0) && fieldStates.every((r) => r.on === r.worth)
  const [isPicking, setIsPicking] = useState(false)
  const fieldMode: FieldMode = isPicking ? 'pick' : !fieldStates.some((r) => r.on > 0) ? (isAnyFollowing || !writing.length ? 'none' : 'pick') : isAllWritten ? 'all' : 'pick'
  const setFieldMode = (mode: FieldMode) => {
    setIsPicking(mode === 'pick')
    if (mode !== 'pick') setAllFields(mode === 'all')
  }

  // ---- The current place as a tree, in the same shape as the Jellyfin layout ----
  const isInLibrary = !!library && dir.toLowerCase().startsWith(library.toLowerCase().replace(/[\\/]+$/, '') + '\\')
  const currentTree = isInLibrary
    ? { top: withSeparator(library!), levels: dir.slice(library!.replace(/[\\/]+$/, '').length + 1).split(/[\\/]/) }
    : { top: parentDir(dir) ? withSeparator(parentDir(dir)!) : '', levels: [baseName(dir)] }

  // ---- What applying would change, for the Filenames and Fields rows ----
  const counts = targets.map((f) => changeCount(f, edits[f.path]))
  const renames = counts.filter((c) => c.hasRename).length
  const tagged = counts.filter((c) => c.fields > 0).length
  const nfos = counts.filter((c) => c.hasNfo).length
  const moves = counts.filter((c) => c.hasMove).length
  const moveDests = [...new Set(targets.filter((f) => edits[f.path].shouldMove).map((f) => destOf(f.path)).filter((to) => to !== undefined))]
  const movedTo = !moves
    ? misplaced.length
      ? `${misplaced.length} belong${misplaced.length === 1 ? 's' : ''} elsewhere`
      : placeable.length
        ? 'All in place'
        : 'No match to place them by'
    : moveDests.length === 1
      ? `To ${baseName(moveDests[0])}`
      : moveDests.length
        ? `To ${moveDests.length} folders`
        : '…'

  // ---- Theme music and backdrops ----
  /** They're copied next to a checked video, so without one they wait. */
  const extrasWait = targets.some((f) => parentDir(f.path) === dir) ? '' : ' Waits until a file in this folder is checked.'
  const pickExtras = async (kind: 'theme' | 'backdrops') => {
    const picked = await window.api.chooseExtras(kind)
    if (!picked.length) return
    props.onExtras(kind === 'theme' ? { ...extras, theme: picked[0] } : { ...extras, backdrops: [...(extras?.backdrops ?? []), ...picked] })
  }
  const dropExtra = (kind: 'theme' | 'backdrops') => {
    const next = { ...extras, [kind]: undefined }
    props.onExtras(next.theme || next.backdrops?.length ? next : undefined)
  }

  const fieldRow = ({ id, label, worth, on, worthAll }: (typeof fieldStates)[number]) => (
    <tr key={id} className={on ? '' : 'off'}>
      <td className="col-check">
        <input
          type="checkbox"
          aria-label={`Write ${label} for the checked files`}
          checked={on > 0 && on === worth}
          ref={(el) => {
            if (el) el.indeterminate = on > 0 && on < worth
          }}
          disabled={!worth}
          onChange={(e) => setField(id, e.target.checked)}
        />
      </td>
      <td className="col-name">
        {label}
        {on > 0 && on < worth && <span className="muted small"> · on for {on}</span>}
      </td>
      <td className={worthAll ? 'col-count' : 'col-count muted'}>
        {worthAll} of {targets.length}
      </td>
    </tr>
  )

  /** What the Move row does, in one line. The table under it says which file goes where. */
  const moveDetail =
    status === 'matches'
      ? 'Already in its Jellyfin folder.'
      : !placeable.length
        ? matched.length && !usable.length
          ? 'These files are locked. Unlock them to change them.'
          : specials.length
            ? 'Specials stay here. Pick Season 00 under Specials to place them.'
          : 'Needs checked files with a TMDB match, so it knows the show folder.'
        : !misplaced.length
          ? 'Everything here is already in place.'
          : isWholeFolder
            ? moveMode === 'off'
              ? 'This folder stays where it is.'
              : isSameFolder(parentDir(destDir!), parentDir(dir))
                ? 'Renames this folder.'
                : `Moves the whole folder into ${isTv ? 'the show folder' : 'your library'}.`
            : moving.length
              ? `Moves ${moving.length} of ${plural(targets.length, 'video')}.`
              : moveMode === 'move'
                ? 'Nothing moves. Every file below is set to stay.'
                : `Nothing moves. With Move on, ${misplaced.length} of ${plural(targets.length, 'video')} would.`
  const placedCount = placeable.length - misplaced.length
  const hasLayout = status !== 'matches' && placeable.length > 0

  // ---- New names, for the table under Filenames ----
  const newNames = nameTargets.flatMap((f) => {
    const e = edits[f.path]
    const next = e.shouldRename && e.rename.trim() ? finalName(f, e) : f.name
    return next === f.name ? [] : [{ path: f.path, name: f.name, next }]
  })

  const nameDetail =
    nameMode === 'keep'
      ? `${ownNames ? 'Every other' : 'Every'} checked file keeps its name.`
      : [
          renames ? `Renames ${renames} of ${plural(targets.length, 'file')}.` : 'No file gets a new name.',
          keeping > 0 && `${keeping} set to keep theirs.`,
          nameTargets.length > named && `${nameTargets.length - named} without a match keep theirs.`,
        ]
          .filter(Boolean)
          .join(' ')

  /** Said under a setting when some checked files were set in their own panel. */
  const ownNote = (count: number, what: string) =>
    count > 0 && (
      <p className="setting-detail">
        {plural(count, 'file')} {count === 1 ? 'has its' : 'have their'} own {what}. This setting doesn't change {count === 1 ? 'it' : 'them'}.
      </p>
    )

  const fieldNames = writing.map((r) => r.label).join(', ')
  const fieldDetail = !writing.length
    ? 'Nothing is written.'
    : tagged
      ? `Updates ${plural(tagged, 'file')}: ${fieldNames}.`
      : `The checked files already have these values: ${fieldNames}.`

  const taggedWith = [!writing.length ? 'No fields picked' : !tagged ? 'Already up to date' : fieldMode === 'all' ? 'All fields' : plural(writing.length, 'field'), nfos && `${nfos} .nfo`].filter(Boolean).join(', ')

  return (
    <div className="pane folder-pane">
      <header className="dp-head">
        <div className="dp-head-text">
          <div className="dp-kicker">
            Folder · {plural(files.length, 'video')}
            {inSubfolders ? ` (${inSubfolders} in subfolders)` : ''} · {matched.length} matched · {targets.length} checked
          </div>
          <h2 className="dp-title">{baseName(dir)}</h2>
          <div className="dp-from">{parentDir(dir) ?? dir}</div>
        </div>
        <div className="dp-head-actions">
          <ViewButton path={dir} kind="folder" />
        </div>
      </header>
      {!targets.length && <div className="note">Check files in this folder to change them here.</div>}
      {targets.length > 0 && targets.length < usable.length && (
        <div className="note">
          {targets.length} of {plural(files.length, 'video')} checked, so changes here only go to {targets.length === 1 ? targets[0].name : 'those'}.
        </div>
      )}

      {targets.length > 0 && (
        <ChangeSummary
          renamed={renames}
          keeping={targets.length - renames}
          moved={moves}
          movedTo={movedTo}
          tagged={tagged}
          taggedWith={taggedWith}
          problems={files.filter((f) => props.problems.has(f.path)).length}
        />
      )}

      <FolderProblems files={files} edits={edits} problems={props.problems} onOpenFile={props.onOpenFile} />

      <div className="panel-rows">
        <SettingRow
          name="Match"
          detail={
            shows.size === 0
              ? 'Nothing matched yet.'
              : [...shows].map(([key, s]) => (
                  <div key={key}>
                    {s.label}
                    {s.seasons.size > 0 && `, season ${[...s.seasons].sort((a, b) => Number(a) - Number(b)).join(', ')}`}
                    {shows.size > 1 && ` · ${plural(s.count, 'file')}`}
                  </div>
                ))
          }
          control={
            <button className="btn small" disabled={!unlocked} title={unlocked < files.length ? 'Locked files keep their match.' : undefined} onClick={props.onChangeMatch}>
              Change match for all {unlocked}
            </button>
          }
        >
          {parts.length > 0 && (
            <div className="note part-note">
              <span>
                {plural(parts.length, 'checked file')} {parts.length === 1 ? 'is part of a multi-part episode' : 'are parts of multi-part episodes'} and {parts.length === 1 ? 'has' : 'have'} no .nfo {parts.some((f) => f.hasNfo) ? 'with a clean title ' : ''}yet. Without one, Jellyfin shows TMDB's "(1)" in the title.
              </span>
              <button className="btn small" onClick={() => onUpdate(parts.map((f) => f.path), (_f, e) => ({ ...e, shouldWriteNfo: true }))}>
                Turn on .nfo for {parts.length === 1 ? 'it' : 'these'}
              </button>
            </div>
          )}
        </SettingRow>

        <SettingRow
          name="Move videos"
          detail={moveDetail}
          control={
            hasLayout && (
              <Segmented
                label="Move videos"
                value={moveMode}
                onChange={(mode) => mode !== moveMode && setMoveMode(mode)}
                options={[
                  { id: 'off', label: "Don't move" },
                  { id: 'move', label: 'Move', isDisabled: !misplaced.length, title: misplaced.length ? undefined : 'Nothing here needs to move.' },
                ]}
              />
            )
          }
        >
          {hasLayout && !plan?.error && misplaced.length > 0 && (
            <>
              <MoveTable rows={moveRows} nameLabel={isWholeFolder ? 'Folder' : 'File'} summary={`${moving.length} of ${plural(moveRows.length, 'file')} ticked to move`} limit={TABLE_LIMIT} foldKey="moves" onToggle={isWholeFolder ? undefined : props.onMoving} />
              <p className="setting-detail">
                {isWholeFolder
                  ? `${files.length === 1 ? 'Its video goes' : `All ${files.length} videos go`} with it, along with subtitles, artwork and everything else inside.`
                  : `${placedCount ? `${placedCount} more ${placedCount === 1 ? 'is' : 'are'} already in the right folder. ` : ''}Subtitles, .nfo files and thumbnails go with each video.`}
              </p>
            </>
          )}
          {hasLayout && ownMoves.length > 0 && (
            <p className="setting-detail">
              {plural(ownMoves.length, 'file')} {ownMoves.length === 1 ? 'has its' : 'have their'} own choice, so Don't move and Move above skip {ownMoves.length === 1 ? 'it' : 'them'}.{' '}
              <button className="link-btn" onClick={() => props.onFollowFolder(ownMoves.map((f) => f.path))}>
                Same as folder
              </button>
            </p>
          )}
          {hasLayout && moveMode === 'move' && plan?.reason && <p className="small text-warn">{plan.reason}</p>}
          {hasLayout && plan?.error && <p className="text-bad small">{plan.error}</p>}
          {hasLayout && !plan?.error && (
            <div className="fp-layout">
              <div className="fp-tree">
                <div className="muted">Current</div>
                {currentTree.top}
                {currentTree.levels.map((name, i) => (
                  <TreeLine key={i} level={i}>
                    {i === currentTree.levels.length - 1 ? `${withSeparator(name)}  ${plural(files.length - inSubfolders, 'video')}${inSubfolders ? `, ${inSubfolders} more in subfolders` : ''}` : name}
                  </TreeLine>
                ))}
              </div>
              {showDir && (
                <div className={moveMode === 'move' ? 'fp-tree after on' : 'fp-tree after'}>
                  <div className="muted">Jellyfin ({moveMode === 'move' ? 'selected layout' : 'preview'})</div>
                  {library ? withSeparator(library) : ''}
                  <TreeLine level={0}>
                    {baseName(showDir)}
                    {plan?.isNewShowFolder ? '  (new)' : ''}
                  </TreeLine>
                  {extras?.theme && (
                    <TreeLine level={1} mark="├">
                      theme{extras.theme.slice(extras.theme.lastIndexOf('.')).toLowerCase()}
                    </TreeLine>
                  )}
                  {!!extras?.backdrops?.length && (
                    <TreeLine level={1} mark="├">
                      backdrops\  {plural(extras.backdrops.length, 'video')}
                    </TreeLine>
                  )}
                  {isTv &&
                    groups.map((g, i) => (
                      <TreeLine key={g.to} level={1} mark={i === groups.length - 1 ? '└' : '├'}>
                        {baseName(g.to)}\  {plural(plan?.isWholeFolder ? files.length : g.count, 'video')}
                        {plan?.isWholeFolder ? ' and everything else in the folder' : g.inPlace === g.count ? ' (already there)' : g.inPlace ? ` (${g.inPlace} already there)` : ''}
                      </TreeLine>
                    ))}
                </div>
              )}
            </div>
          )}
        </SettingRow>

        {specials.length > 0 && (
          <SettingRow
            name="Specials"
            detail={specialsDetail}
            control={
              <Segmented
                label="Specials"
                value={specialsMode}
                onChange={(mode) => mode !== specialsMode && props.onSpecials(specials.map((f) => f.path), mode === 'leave')}
                options={[
                  { id: 'leave', label: 'Leave' },
                  { id: 'season00', label: 'Season 00' },
                ]}
              />
            }
          />
        )}

        {hasLayout && (
          <SettingRow
            name="Library"
            detail={
              <>
                <div className="mono setting-value">{library ?? '…'}</div>
                {libraryRoot ? 'The folder you chose to hold your show folders.' : 'The folder above this show, which holds your show folders.'}
              </>
            }
            control={
              <Segmented
                label="Library folder"
                value={libraryRoot ? 'picked' : 'auto'}
                onChange={setLibraryMode}
                options={[
                  { id: 'auto', label: 'Automatic' },
                  { id: 'picked', label: libraryRoot ? 'Chosen (change…)' : 'Choose folder…' },
                ]}
              />
            }
          />
        )}

        {hasLayout && firstTarget && (
          <SettingRow
            name="Show folder"
            detail={
              <>
                <div className="mono setting-value">{existingShow ?? sampleShow}</div>
                {existingShow
                  ? "Already exists, so the files go there and it isn't renamed. The choice here only names new show folders."
                  : plan?.isNewShowFolder
                    ? 'New, created when you apply. The ID tag tells Jellyfin exactly which TMDB show it is. Used for every new show folder.'
                    : 'Already exists, used as it is. The choice here only names new show folders.'}
              </>
            }
            control={
              <Segmented
                label="Show folder name"
                value={showMode}
                onChange={setShowMode}
                options={[
                  { id: 'name', label: 'Name' },
                  { id: 'year', label: '+ Year', isDisabled: !year, title: year ? `(${year})` : 'TMDB has no year for this one' },
                  { id: 'id', label: '+ ID tag', title: firstTarget.tmdbId ? idTag(firstTarget.tmdbId) : undefined },
                  { id: 'both', label: 'Both', isDisabled: !year },
                ]}
              />
            }
          />
        )}

        {hasLayout && isTv && (
          <SettingRow
            name="Season folder"
            detail={
              isOneSeason ? (
                <>
                  <div className="mono setting-value">{seasonName}</div>
                  Jellyfin reads the number. A label after the dash is only for you.
                  {isLabelFromFolder ? ' This one was taken from the current folder name.' : ''}{' '}
                  {tmdbTitle && cleanSeasonLabel(seasonLabel) !== tmdbTitle && (
                    <button className="link-btn" onClick={() => setSeasonLabel(tmdbTitle)}>
                      Use TMDB's "{tmdbTitle}"
                    </button>
                  )}
                </>
              ) : (
                `These episodes are from ${seasonNumbers.size} seasons, so each goes to its own season folder${groups.length > 1 ? `: ${groups.map((g) => `"${baseName(g.to)}"`).join(', ')}` : ''}.`
              )
            }
            control={
              isOneSeason && (
                <Segmented
                  label="Season folder name"
                  value={labelMode}
                  onChange={setLabelMode}
                  options={[
                    { id: 'number', label: 'Number only' },
                    { id: 'label', label: 'With a label' },
                  ]}
                />
              )
            }
          >
            {isOneSeason && labelMode === 'label' && (
              <div className="season-name">
                <span className="season-fixed" title="Jellyfin reads the season number from this part, so it can't be changed.">
                  {seasonPrefix}
                </span>
                <span className="muted">-</span>
                <ClearableInput
                  isWrapping
                  className="pattern-input"
                  wrapClassName="grow"
                  value={seasonLabel}
                  onChange={setSeasonLabel}
                  placeholder="Label for you"
                  aria-label="Season folder label"
                  spellCheck={false}
                  autoFocus={isLabelOpen && !seasonLabel}
                />
              </div>
            )}
          </SettingRow>
        )}

        <SettingRow
          name="Theme music"
          detail={extras?.theme ? `Copies ${baseName(extras.theme)} into the show folder.${extrasWait}` : 'None. Optional, plays while you browse the show in Jellyfin.'}
          control={
            <Segmented
              label="Theme music"
              value={extras?.theme ? 'file' : 'none'}
              onChange={(mode) => (mode === 'none' ? dropExtra('theme') : void pickExtras('theme'))}
              options={[
                { id: 'none', label: 'None' },
                { id: 'file', label: extras?.theme ? 'Chosen (change…)' : 'Choose file…' },
              ]}
            />
          }
        />
        <SettingRow
          name="Backdrop videos"
          detail={
            extras?.backdrops?.length
              ? `Copies ${extras.backdrops.map(baseName).join(', ')} into the show folder.${extras.theme ? ' Jellyfin plays these instead of the theme music.' : ''}${extrasWait}`
              : 'None. Optional, plays behind the show in Jellyfin.'
          }
          control={
            <Segmented
              label="Backdrop videos"
              value={extras?.backdrops?.length ? 'files' : 'none'}
              onChange={(mode) => (mode === 'none' ? dropExtra('backdrops') : void pickExtras('backdrops'))}
              options={[
                { id: 'none', label: 'None' },
                { id: 'files', label: extras?.backdrops?.length ? `${extras.backdrops.length} chosen (add…)` : 'Choose files…' },
              ]}
            />
          }
        />

        <SettingRow
          name="Filenames"
          detail={nameDetail}
          control={
            <Segmented
              label="Filenames"
              value={nameMode}
              onChange={(mode) => mode !== nameMode && setNameMode(mode)}
              options={[
                { id: 'keep', label: 'Keep current names', isDisabled: !nameTargets.length },
                { id: 'rename', label: 'Rename', isDisabled: !named, title: named ? undefined : 'Needs checked files with a TMDB match.' },
              ]}
            />
          }
        >
          {ownNote(ownNames, ownNames === 1 ? 'name' : 'names')}
          {nameMode === 'rename' && named > 0 && (
            <>
              <div className="labeled">
                <Labeled label="Pattern">
                  <PatternField value={pattern} onChange={changePattern} tokens={PATTERN_TOKENS} label="Filename pattern" />
                  <div className="pattern-tools">
                    <select className="small-select" aria-label="Ready-made patterns" value="" onChange={(e) => e.target.value && changePattern(e.target.value)}>
                      <option value="">Ready-made patterns…</option>
                      {PATTERN_PRESETS.map((p) => (
                        <option key={p.label} value={p.pattern}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </Labeled>
              </div>
              {!isPatternUsed && (
                <div className="fp-actions">
                  <span className="setting-detail">The names below use each file's own name style, not this pattern.</span>
                  <button className="btn small" disabled={!pattern.trim()} onClick={() => usePattern(pattern)}>
                    Use this pattern
                  </button>
                </div>
              )}
              {newNames.length > 0 && (
                <PreviewTable
                  className="compare"
                  summary={plural(newNames.length, 'new name')}
                  limit={TABLE_LIMIT}
                  foldKey="names"
                  head={
                    <>
                      <th>Current name</th>
                      <th>New name</th>
                    </>
                  }
                  rows={newNames.map(({ path, name, next }) => (
                    <tr key={path}>
                      <td className="col-from">{name}</td>
                      <td>{next}</td>
                    </tr>
                  ))}
                />
              )}
            </>
          )}
        </SettingRow>

        <SettingRow
          name="Fields to write"
          detail={fieldDetail}
          control={
            <Segmented
              label="Fields to write"
              value={fieldMode}
              onChange={(mode) => mode !== fieldMode && setFieldMode(mode)}
              options={[
                { id: 'none', label: 'None', isDisabled: !isAnyFollowing },
                { id: 'all', label: 'All', isDisabled: !isAnyFollowing },
                { id: 'pick', label: 'Pick', isDisabled: !targets.length },
              ]}
            />
          }
        >
          {ownNote(ownFields, 'field choices')}
          {fieldMode === 'pick' && (
            // Every field shows, ticked or not, so nothing is hidden while picking.
            <PreviewTable
              className="fp-fields"
              summary={`${fieldStates.filter((r) => r.on > 0).length} of ${plural(fieldStates.length, 'field')} ticked`}
              head={
                <>
                  <th className="col-check" aria-label="Write" />
                  <th className="col-name">Field</th>
                  <th className="col-count">Files with a value</th>
                </>
              }
              rows={fieldStates.map(fieldRow)}
            />
          )}
        </SettingRow>

        <SettingRow
          name=".nfo file"
          detail={nfoDetail}
          control={
            <Segmented
              label=".nfo file"
              value={nfoMode}
              onChange={(mode) => mode !== nfoMode && onUpdate(nfoTargets.map((f) => f.path), (_f, e) => ({ ...e, shouldWriteNfo: mode === 'write' }))}
              options={[
                { id: 'skip', label: "Don't write", isDisabled: !nfoTargets.length },
                { id: 'write', label: 'Write', isDisabled: !nfoTargets.length },
              ]}
            />
          }
        />
      </div>
    </div>
  )
}

/** Where these videos would go, asked again whenever that changes. The last answer stays until the new one is in. */
const useMovePlan = (request: FolderMoveRequest): FolderMovePlan | undefined => {
  const [plan, setPlan] = useState<FolderMovePlan>()
  const requestKey = JSON.stringify(request)
  useEffect(() => {
    if (!request.items.length) {
      setPlan(undefined)
      return
    }
    let isLive = true
    const t = setTimeout(() => {
      void window.api.folderMovePreview(request).then((p) => isLive && setPlan(p))
    }, 150)
    return () => {
      isLive = false
      clearTimeout(t)
    }
    // requestKey stands in for request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey])
  return plan
}

/** One folder in a tree. A long name wraps beside its branch, not under it. */
const TreeLine = ({ level, mark = '└', children }: { level: number; mark?: string; children: ReactNode }) => (
  <div className="tree-line" style={{ paddingLeft: `${level * 1.6}em` }}>
    <span aria-hidden="true">{mark}</span>
    <span>{children}</span>
  </div>
)

export default FolderPanel
