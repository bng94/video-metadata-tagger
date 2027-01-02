import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ApplyItem, ApplyResult, ApplyStep, FolderMove, Match, MatchOverride, MediaFile, TokenStatus } from '@/types'
import { extrasHome, extrasLevel, ownerOf, type ExtraPick, type FoundExtras, type PickedExtras, type PlannedExtra } from '@shared/extras'
import { isSeasonFolder } from '@shared/folderNames'
import { companionName } from '@shared/companions'
import { baseName, isInFolder, joinPath, parentDir, type MoveChoice, type MoveOptions } from '@shared/library'
import { readDefaults, type Defaults } from '@shared/defaults'
import { mergeResults, partsOf, pathNow, remainingItem } from '@shared/applyReport'
import ApplyDialog, { type ApplyPhase, type ApplyProblem, type ApplyReport, type CurrentFile } from '@features/review/ApplyDialog'
import ConfirmDialog from '@features/review/ConfirmDialog'
import DetailPane from '@features/file-detail/DetailPane'
import FileList from '@features/file-list/FileList'
import type { ExtrasPlace } from '@features/folder-panel/ExtrasRows'
import FolderPanel from '@features/folder-panel/FolderPanel'
import SeriesPanel from '@features/folder-panel/SeriesPanel'
import MatchDialog from '@features/match/MatchDialog'
import SettingsDialog from '@features/settings/SettingsDialog'
import { missingChanges } from '@shared/verify'
import { applyTheme, initialTheme, type Theme } from '@utils/theme'
import { describeItem } from '@utils/describeItem'
import { errorText } from '@utils/errorText'
import { folderRows, folderStatus, placeName, withFolderMove } from '@utils/folders'
import { findDone, findProblems } from '@utils/problems'
import { placeSpecials } from '@utils/specials'
import { useVersionNames } from '@utils/versions'
import { afterApplying, changeCount, editFromMatch, followFolderFields, followFolderName, hasChanges, hasOpenSpotConflict, moveTarget, needsPartNfo, seasonOf, toApplyItem, withEarlierChoices, withFirstSpot, type FileEdit, type LookupState } from '@utils/edits'

const LOOKUP_PARALLEL = 4
const LAST_FOLDER_KEY = 'lastFolder'
const DEFAULTS_KEY = 'defaults'
const DISMISSED_KEY = 'dismissedTips'

/** What's loaded: a whole folder, or files picked one by one. */
type Source = ({ kind: 'folder'; path: string } | { kind: 'files'; paths: string[] }) & {
  /** Other folders of the series that were added from its panel. */
  added?: string[]
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

/** Both lists in the scan's order, each file once. */
const mergeFiles = (list: MediaFile[], more: MediaFile[]): MediaFile[] =>
  more.length ? [...new Map([...list, ...more].map((f) => [f.path.toLowerCase(), f])).values()].sort((a, b) => byName(a.path, b.path)) : list

/** What a scan carries over from the one before, by lowercase path. Nothing: everything starts fresh. */
interface ScanMemory {
  /** Files that keep their match and every edit, so they aren't looked up again. */
  kept?: Map<string, { match: Match; edit: FileEdit; isDismissed?: boolean }>
  /** Edits whose choices (checked, name style, fields left out) go on top of the new match. */
  choices?: Map<string, FileEdit>
  /** Theme music and backdrops still to be copied, by folder. */
  extras?: Record<string, ExtraPick[]>
}

type ApplyOutcome = Awaited<ReturnType<typeof window.api.apply>>

interface Applied {
  items: ApplyItem[]
  results: ApplyResult[]
  folders: FolderMove[]
}

/** One Review's changes, over every try at them. */
interface Attempt {
  /** Everything that was asked for, and how far each file is now. */
  whole: Applied
  /** The part the list doesn't show yet, because the drive was gone when it should have been read again. */
  unlisted?: Applied
  /** What went wrong with theme music and backdrops. */
  notes: string[]
  /** The theme music and backdrops that were added. */
  extras: PlannedExtra[]
  nowShowing?: string
}

const dirOf = (p: string) => p.replace(/[\\/][^\\/]*$/, '')

/** Toolbar text for the loaded source. */
const sourceLabel = (src: Source | undefined): string => {
  if (!src) return 'No folder or files selected'
  if (src.added?.length) return `${sourceLabel({ ...src, added: undefined })} + ${src.added.length} more ${src.added.length === 1 ? 'folder' : 'folders'}`
  if (src.kind === 'folder') return src.path
  if (src.paths.length === 1) return src.paths[0]
  const dirs = new Set(src.paths.map(dirOf))
  return dirs.size === 1 ? `${src.paths.length} files in ${[...dirs][0]}` : `${src.paths.length} files from ${dirs.size} folders`
}

/** The theme music and backdrops that were added, by folder, e.g. ["Theme song added to Severance (2022)\\Season 2"]. */
const describeExtras = (done: PlannedExtra[]): string[] => {
  const counts = new Map<string, number>()
  for (const { kind, path, removes, renames, dir } of done) {
    const where = !path && removes ? ownerOf(removes) : dir
    const what = `${kind === 'theme' ? 'Theme song' : kind === 'images' ? 'Backdrop image' : 'Theme video'}|${renames ? 'renamed in' : !path ? 'deleted from' : removes ? 'replaced in' : 'added to'} ${placeName(where, isSeasonFolder(baseName(where)))}`
    counts.set(what, (counts.get(what) ?? 0) + 1)
  }
  return [...counts].map(([key, n]) => {
    const [what, where] = key.split('|')
    return `${n === 1 ? what : `${n} ${what.toLowerCase()}s`} ${where}`
  })
}

/** What was done to these videos, also when it wasn't everything, e.g. ["4 files renamed", "Details written to 4 files"]. */
const describeChanges = (applied: { item: ApplyItem; result: ApplyResult }[]): string[] => {
  const count = (n: number) => `${n} file${n === 1 ? '' : 's'}`
  const countDone = (step: ApplyStep) => applied.filter(({ item, result }) => result.done?.includes(step) && partsOf(item, result.isMovedWithFolder).includes(step)).length
  const [tagged, renamed, moved, nfos] = [countDone('details'), countDone('rename'), countDone('move'), countDone('nfo')]
  return [
    renamed && `${count(renamed)} renamed`,
    tagged && `Details written to ${count(tagged)}`,
    nfos && `${nfos} .nfo file${nfos === 1 ? '' : 's'} written`,
    moved && `${count(moved)} moved into ${moved === 1 ? 'its Jellyfin folder' : 'their Jellyfin folders'}`,
  ].filter((line) => typeof line === 'string')
}

/** What Settings > Defaults says, or what the settings before it said. */
const savedDefaults = (): Defaults =>
  readDefaults({
    defaults: localStorage.getItem(DEFAULTS_KEY),
    folderNaming: localStorage.getItem('folderNaming'),
    organizeFolders: localStorage.getItem('organizeFolders'),
  })

/**
 * A dismissed tip about where a file belongs, by lowercase path. "stay": the file never moves, whatever its
 * folder does. "tip": only the optional tip for a special that's left with its season.
 */
type Dismissed = Map<string, 'stay' | 'tip'>

const savedDismissed = (): Dismissed => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '{}')
    return new Map(Object.entries(saved ?? {}).filter((e): e is [string, 'stay' | 'tip'] => e[1] === 'stay' || e[1] === 'tip'))
  } catch {
    return new Map()
  }
}

const App = () => {
  const [token, setToken] = useState<TokenStatus>()
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [source, setSource] = useState<Source>()
  const [isRecursive, setIsRecursive] = useState(true)
  const [isScanning, setIsScanning] = useState(false)
  const [files, setFiles] = useState<MediaFile[]>([])
  const [lookups, setLookups] = useState<Record<string, LookupState>>({})
  const [ownEdits, setEdits] = useState<Record<string, FileEdit>>({})
  /** Why the last scan read nothing, e.g. a drive that isn't connected. */
  const [scanError, setScanError] = useState<string>()
  const [selected, setSelected] = useState<string>()
  /** Change match for one file, or for a folder's files when `group` is set. */
  const [matchFor, setMatchFor] = useState<{ file: MediaFile; group?: MediaFile[] }>()
  /** A folder's panel is open instead of a file's. */
  const [selectedFolder, setSelectedFolder] = useState<string>()
  const [defaults, setDefaults] = useState(savedDefaults)
  /**
   * The defaults the open folder or files started with. New ones saved in Settings wait for the next
   * folder or files, so nothing already set up here changes by itself.
   */
  const startedWith = useRef(defaults)
  /** How new show folders are named. Starts from the defaults for every folder or files opened. Season folders are named per folder. */
  const [moveOpts, setMoveOptsState] = useState<MoveOptions>({ showPattern: defaults.showPattern })
  // runLookup is created once, so it reads the current naming from here.
  /** With the specials that stay with their season placed there. That depends on the files around them. */
  const placed = useMemo(() => placeSpecials({ files, lookups, edits: ownEdits, opts: moveOpts }), [files, lookups, ownEdits, moveOpts])
  /** And with the versions of a movie named after their folder. */
  const edits = useVersionNames({ files, lookups, edits: placed, opts: moveOpts })
  const moveOptsRef = useRef(moveOpts)
  moveOptsRef.current = moveOpts
  /**
   * Files with their own Move choice, by lowercase path. Kept outside `edits` because a rescan or a
   * new match starts those over, and "Don't move" has to outlast both. Forgotten when the app closes,
   * except where a tip was dismissed.
   */
  const dismissed = useRef(savedDismissed())
  const moveChoices = useRef(new Map<string, MoveChoice>([...dismissed.current].flatMap(([path, what]) => (what === 'stay' ? [[path, 'stay'] as const] : []))))
  const setDismissed = (next: Dismissed) => {
    dismissed.current = next
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(Object.fromEntries(next)))
  }
  /** Edits from before the last scan, for files whose lookup is still on its way. */
  const earlierEdits = useRef(new Map<string, FileEdit>())
  /** Renames new show folders, and works out again which matched files move. Each folder's own answer stays. */
  const setMoveOpts = (opts: MoveOptions) => {
    setMoveOptsState(opts)
    setEdits((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([path, edit]) => {
          const l = lookups[path]
          return [path, l?.status === 'done' ? withFolderMove({ path, edit, match: l.match, opts }) : edit]
        }),
      ),
    )
  }
  const saveDefaults = (next: Defaults) => {
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify(next))
    setDefaults(next)
  }
  /** Opens a folder or files the user picked, starting from the defaults as they are now. */
  const open = (src: Source) => {
    startedWith.current = defaults
    moveOptsRef.current = { showPattern: defaults.showPattern }
    setMoveOptsState(moveOptsRef.current)
    setIsOnlyProblems(false)
    setSource(src)
    void scan(src)
  }
  /** The file list shows only the files that need review. */
  const [isOnlyProblems, setIsOnlyProblems] = useState(false)
  /** Theme music and backdrops to copy in, by folder. */
  const [extras, setExtras] = useState<Record<string, ExtraPick[]>>({})
  /** Set while Review is open: the files that were checked when it opened. A match that comes in meanwhile doesn't join them. */
  const [reviewing, setReviewing] = useState<Set<string>>()
  /** The apply dialog: open from confirming until the user closes it. */
  const [run, setRun] = useState<{
    phase: ApplyPhase
    progress: { done: number; total: number }
    folders: FolderMove[]
    current?: CurrentFile
    /** Stop was clicked; waiting for the file in progress to be let go. */
    isStopping?: boolean
    report?: ApplyReport
  }>()
  /** The items being applied, so progress messages (which give an index) can name the file. */
  const applyItems = useRef<ApplyItem[]>([])
  /** What the open dialog is about, over every try. Starts over with the next Review. */
  const attempt = useRef<Attempt>(undefined)
  const progress = run && run.phase !== 'done' ? run.progress : undefined
  const [locked, setLocked] = useState<Set<string>>(new Set())
  const scanId = useRef(0)
  // Progress messages can arrive after apply() has returned; this drops those late ones.
  const applying = useRef(false)

  useEffect(() => {
    void window.api.tokenStatus().then((s) => {
      setToken(s)
      if (!s.hasToken) setIsSettingsOpen(true)
    })
    const offProgress = window.api.onApplyProgress((done, total) => {
      if (applying.current) setRun((r) => (r ? { ...r, progress: { done, total } } : r))
    })
    const offFolder = window.api.onApplyFolder((move) => {
      if (applying.current) setRun((r) => (r ? { ...r, folders: [...r.folders, move] } : r))
    })
    const offCurrent = window.api.onApplyCurrent((index) => {
      const item = applyItems.current[index]
      if (!applying.current || !item) return
      setRun((r) => {
        if (!r) return r
        const steps = describeItem(item, r.folders.some((f) => f.from === parentDir(item.path))).map((s) => ({ ...s, state: 'todo' as const }))
        return { ...r, current: { index, name: baseName(item.path), steps } }
      })
    })
    const offStep = window.api.onApplyStep((index, step, isOk) => {
      if (!applying.current) return
      setRun((r) => {
        if (r?.current?.index !== index) return r
        const steps = r.current.steps.map((s) => (s.id === step ? { ...s, state: isOk ? ('done' as const) : ('failed' as const) } : s))
        return { ...r, current: { ...r.current, steps } }
      })
    })
    return () => {
      offProgress()
      offFolder()
      offCurrent()
      offStep()
    }
  }, [])

  /** The newest lookup of each file. An earlier one that answers later (say a match changed meanwhile) is dropped. */
  const latestLookup = useRef(new Map<string, symbol>())
  const runLookup = useCallback(async (file: MediaFile, override?: MatchOverride) => {
    const id = Symbol(file.path)
    latestLookup.current.set(file.path, id)
    const isStale = () => latestLookup.current.get(file.path) !== id
    setLookups((l) => ({ ...l, [file.path]: { status: 'loading' } }))
    try {
      const match = await window.api.lookup(file, override)
      if (isStale()) return
      setLookups((l) => ({ ...l, [file.path]: { status: 'done', match } }))
      const opts = moveOptsRef.current
      setEdits((e) => {
        // A new match brings new values. What the user chose for the file stays.
        const earlier = e[file.path] ?? earlierEdits.current.get(file.path.toLowerCase())
        const fresh = { ...editFromMatch({ file, match, defaults: startedWith.current }), moveChoice: moveChoices.current.get(file.path.toLowerCase()), isTipDismissed: dismissed.current.get(file.path.toLowerCase()) === 'tip' || undefined }
        const edit = earlier ? withEarlierChoices({ file, edit: fresh, match, earlier }) : fresh
        return { ...e, [file.path]: withFolderMove({ path: file.path, edit, match, opts, isFolderMoving: edit.isFolderMoving ?? startedWith.current.isMoving }) }
      })
    } catch (err) {
      if (!isStale()) setLookups((l) => ({ ...l, [file.path]: { status: 'error', error: errorText(err) } }))
    }
  }, [])

  /** Looks files up a few at a time, until another scan starts. */
  const lookUpAll = useCallback(
    async ({ id, list }: { id: number; list: MediaFile[] }) => {
      const queue = [...list]
      const worker = async () => {
        for (let f = queue.shift(); f && id === scanId.current; f = queue.shift()) await runLookup(f)
      }
      await Promise.all(Array.from({ length: LOOKUP_PARALLEL }, worker))
    },
    [runLookup],
  )

  const scan = useCallback(
    async (src: Source, { kept = new Map(), choices = new Map(), extras: extrasLeft = {} }: ScanMemory = {}): Promise<MediaFile[]> => {
      const id = ++scanId.current
      setIsScanning(true)
      setScanError(undefined)
      try {
        const reading = src.kind === 'folder' ? window.api.scan(src.path, isRecursive) : window.api.readFiles(src.paths)
        let found: MediaFile[] = []
        let lockedNow = new Set<string>()
        try {
          // An added folder that's gone by now is left out, rather than stopping the scan.
          const extra = await Promise.all((src.added ?? []).map((dir) => window.api.scan(dir, isRecursive).catch(() => [])))
          // The same goes for the opened folder, while there are videos from an added one to show.
          const main = extra.some((list) => list.length) ? await reading.catch(() => []) : await reading
          const read = mergeFiles(main, extra.flat())
          lockedNow = new Set(await window.api.lockStatus(read.map((f) => f.path)))
          found = read
        } catch (err) {
          if (id === scanId.current) setScanError(errorText(err))
        }
        if (id !== scanId.current) return []
        // Lookups from the scan before no longer count.
        latestLookup.current.clear()
        setFiles(found)
        setLocked(lockedNow)
        earlierEdits.current = choices
        const known = found.flatMap((f) => {
          const k = kept.get(f.path.toLowerCase())
          return k ? [{ path: f.path, ...k }] : []
        })
        setLookups(Object.fromEntries(known.map((k) => [k.path, { status: 'done', match: k.match, isDismissed: k.isDismissed }])))
        setEdits(Object.fromEntries(known.map((k) => [k.path, k.edit])))
        setExtras(extrasLeft)
        // What was open stays open while it's still there.
        setSelected((cur) => (found.some((f) => f.path === cur) ? cur : found[0]?.path))
        setSelectedFolder((cur) => (cur !== undefined && found.some((f) => isInFolder(parentDir(f.path) ?? '', cur)) ? cur : undefined))
        // Look files up a few at a time; results fill in as they arrive. Locked files are skipped until unlocked.
        await lookUpAll({ id, list: found.filter((f) => !lockedNow.has(f.path) && !kept.has(f.path.toLowerCase())) })
        return found
      } finally {
        if (id === scanId.current) setIsScanning(false)
      }
    },
    [isRecursive, lookUpAll],
  )

  /**
   * Scans other folders of a series and adds their videos to the list. What's already listed isn't read
   * again and keeps everything set for it. Gives back the folders that couldn't be opened.
   */
  const addFolders = async (dirs: string[]): Promise<string[]> => {
    if (!source) return []
    // The same scan goes on, so lookups that are still running aren't dropped.
    const id = scanId.current
    setIsScanning(true)
    try {
      const failed: string[] = []
      const read = await Promise.all(
        dirs.map((dir) =>
          window.api.scan(dir, isRecursive).catch((): MediaFile[] => {
            failed.push(dir)
            return []
          }),
        ),
      )
      const listed = new Set(files.map((f) => f.path.toLowerCase()))
      const fresh = read.flat().filter((f) => !listed.has(f.path.toLowerCase()))
      const lockedNow = new Set(await window.api.lockStatus(fresh.map((f) => f.path)))
      if (id !== scanId.current) return []
      const opened = dirs.filter((dir) => !failed.includes(dir))
      setSource((src) => src && { ...src, added: [...new Set([...(src.added ?? []), ...opened])] })
      setFiles((all) => mergeFiles(all, fresh))
      setLocked((all) => new Set([...all, ...lockedNow]))
      void lookUpAll({ id, list: fresh.filter((f) => !lockedNow.has(f.path)) })
      return failed
    } finally {
      if (id === scanId.current) setIsScanning(false)
    }
  }

  /** Reads the same folder or files again. Checks and choices stay; names and values typed by hand start over. */
  const rescan = () => {
    if (!source) return
    const now = Object.entries(edits).map(([path, edit]) => [path.toLowerCase(), edit] as const)
    void scan(source, { choices: new Map([...earlierEdits.current, ...now]), extras })
  }

  /** Where the pickers open: the folder in use, or the folder of the first picked file. */
  const pickerStart = (): string | undefined =>
    source?.kind === 'folder' ? source.path : source?.kind === 'files' ? source.paths[0] : (localStorage.getItem(LAST_FOLDER_KEY) ?? undefined)

  const chooseFolder = async () => {
    const dir = await window.api.chooseFolder(pickerStart())
    if (!dir) return
    localStorage.setItem(LAST_FOLDER_KEY, dir)
    open({ kind: 'folder', path: dir })
  }

  const chooseFiles = async () => {
    const paths = await window.api.chooseFiles(pickerStart())
    if (!paths.length) return
    open({ kind: 'files', paths })
  }

  // Reopen the last folder on launch so you can pick up where you left off.
  const reopened = useRef(false)
  useEffect(() => {
    if (reopened.current || !token?.hasToken) return
    reopened.current = true
    const last = localStorage.getItem(LAST_FOLDER_KEY)
    if (last) {
      const src: Source = { kind: 'folder', path: last }
      setSource(src)
      void scan(src)
    }
  }, [token, scan])

  /** Works out again whether a file moves, as a new season number can put it in or out of place. */
  const withMoveUpdated = (path: string, edit: FileEdit): FileEdit => {
    const l = lookups[path]
    return l?.status === 'done' ? withFolderMove({ path, edit, match: l.match, opts: moveOpts }) : edit
  }

  const updateEdit = (path: string, change: (e: FileEdit) => FileEdit) =>
    setEdits((all) => (all[path] ? { ...all, [path]: withMoveUpdated(path, change(all[path])) } : all))

  const toggleInclude = (path: string, isIncluded: boolean) => updateEdit(path, (e) => ({ ...e, isIncluded, isCheckPicked: true }))

  const checked = useMemo(
    // A file whose new match is still coming, or failed, sits out: its edits are for the old match.
    () => files.filter((f) => edits[f.path]?.isIncluded && lookups[f.path]?.status === 'done' && !locked.has(f.path)),
    [files, edits, lookups, locked],
  )
  /** Checked files that applying would actually change. The rest are left alone, not rewritten. */
  const changing = useMemo(() => checked.filter((f) => hasChanges(f, edits[f.path])), [checked, edits])
  /** What applying sends for each changing file. The review lists exactly these. */
  const pending = useMemo(
    () =>
      changing.map((f) => {
        const l = lookups[f.path]
        return toApplyItem({ file: f, edit: edits[f.path], match: l?.status === 'done' ? l.match : undefined, opts: moveOpts })
      }),
    [changing, edits, lookups, moveOpts],
  )
  /** Checked parts of multi-part episodes that would be left without a clean .nfo title. */
  const partsWithoutNfo = useMemo(
    () =>
      checked.filter((f) => {
        const l = lookups[f.path]
        return needsPartNfo({ file: f, edit: edits[f.path], match: l?.status === 'done' ? l.match : undefined })
      }),
    [checked, edits, lookups],
  )
  /** Checked specials whose .nfo has two spots, with neither picked. */
  const openSpots = useMemo(
    () =>
      checked.filter((f) => {
        const l = lookups[f.path]
        return hasOpenSpotConflict({ file: f, edit: edits[f.path], match: l?.status === 'done' ? l.match : undefined })
      }),
    [checked, edits, lookups],
  )
  const reviewSpots = openSpots.filter((f) => reviewing?.has(f.path))
  /** What Review lists and applying sends. */
  const reviewItems = pending.filter((i) => reviewing?.has(i.path))
  const reviewParts = partsWithoutNfo.filter((f) => reviewing?.has(f.path))
  /** The show or movie a file belongs to, moving or not. */
  const targetOf = (path: string) => {
    const l = lookups[path]
    return edits[path] ? moveTarget({ edit: edits[path], match: l?.status === 'done' ? l.match : undefined, opts: moveOpts }) : undefined
  }
  const turnOnNfo = (of: MediaFile[]) => updateEdits(of.map((f) => f.path), (e) => ({ ...e, shouldWriteNfo: true }))
  /** Checked files that can be locked, including ones just applied. */
  const lockable = useMemo(() => files.filter((f) => edits[f.path]?.isIncluded && !locked.has(f.path)), [files, edits, locked])
  /** What applying would do, in a few words, next to the button. */
  const changeSummary = useMemo(() => {
    const counts = checked.map((f) => changeCount(f, edits[f.path]))
    const count = (has: (c: (typeof counts)[number]) => boolean) => counts.filter(has).length
    const renames = count((c) => c.hasRename)
    const moves = count((c) => c.hasMove)
    const tagged = count((c) => c.fields > 0)
    const nfos = count((c) => c.hasNfo)
    const parts = [
      renames && `${renames} rename${renames === 1 ? '' : 's'}`,
      moves && `${moves} move${moves === 1 ? '' : 's'}`,
      tagged && `${tagged} with new details`,
      nfos && `${nfos} .nfo`,
    ].filter(Boolean)
    return parts.length ? parts.join(', ') : 'nothing to change'
  }, [checked, edits])
  /** Files that need review, and why. */
  const problems = useMemo(() => findProblems({ files, lookups, edits, locked, opts: moveOpts }), [files, lookups, edits, locked, moveOpts])
  const done = useMemo(() => findDone({ files, lookups, edits, locked, opts: moveOpts, problems }), [files, lookups, edits, locked, moveOpts, problems])
  /** Shows one file's panel. */
  const openFile = (path: string) => {
    setSelected(path)
    setSelectedFolder(undefined)
  }
  const [lockNote, setLockNote] = useState<string>()
  // It takes the place of the checked count, so it goes away again.
  useEffect(() => {
    if (!lockNote) return
    const t = setTimeout(() => setLockNote(undefined), 8000)
    return () => clearTimeout(t)
  }, [lockNote])

  /**
   * Reads the specials' .nfo files again: Jellyfin, or the user, can give one a second spot while the app is open.
   * A spot picked here stays, unless the .nfo has two new ones to choose from.
   */
  const refreshSpots = async () => {
    const matchOf = (path: string) => {
      const l = lookups[path]
      return l?.status === 'done' ? l.match : undefined
    }
    const specials = files.filter((f) => edits[f.path] && !locked.has(f.path) && seasonOf(edits[f.path], matchOf(f.path)) === '0')
    if (!specials.length || applying.current) return
    const id = scanId.current
    const states = await window.api.nfoStates(specials.map((f) => f.path))
    // A scan or an apply that began meanwhile reads them itself.
    if (id !== scanId.current || applying.current) return
    const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
    const changed = new Map(
      specials.flatMap((f, i) => {
        const now = { hasNfo: states[i].hasNfo, nfoTitle: states[i].nfoTitle, nfoPlacement: states[i].nfoPlacement, nfoSpotConflict: states[i].nfoSpotConflict }
        const before = { hasNfo: f.hasNfo, nfoTitle: f.nfoTitle, nfoPlacement: f.nfoPlacement, nfoSpotConflict: f.nfoSpotConflict }
        return isSame(now, before) ? [] : [[f.path, { now, before }] as const]
      }),
    )
    if (!changed.size) return
    setFiles((all) => all.map((f) => (changed.has(f.path) ? { ...f, ...changed.get(f.path)!.now } : f)))
    updateWith([...changed.keys()], (file, edit, match) => {
      const { now, before } = changed.get(file.path)!
      const isNewConflict = !!now.nfoSpotConflict && !isSame(now.nfoSpotConflict, before.nfoSpotConflict)
      const isPicked = edit.isSpotPicked && !isNewConflict
      if (isPicked || isSame(now.nfoPlacement, before.nfoPlacement)) return { ...edit, isSpotPicked: isPicked || undefined }
      return { ...edit, isSpotPicked: undefined, placement: now.nfoPlacement ?? match?.placement ?? null }
    })
  }
  // Coming back to the app is when something else may have changed them.
  useEffect(() => {
    const onFocus = () => void refreshSpots()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  })
  const openReview = () => {
    setReviewing(new Set(checked.map((f) => f.path)))
    void refreshSpots()
  }

  const updateEdits = (paths: string[], change: (e: FileEdit) => FileEdit) =>
    setEdits((all) => {
      const next = { ...all }
      for (const p of paths) if (next[p]) next[p] = change(next[p])
      return next
    })

  /** Changes several files' edits with a function that also gets the file and its match. */
  const updateWith = (paths: string[], change: (file: MediaFile, edit: FileEdit, match?: Match) => FileEdit) =>
    setEdits((all) => {
      const next = { ...all }
      for (const p of paths) {
        const f = files.find((x) => x.path === p)
        const l = lookups[p]
        if (f && next[p]) next[p] = withMoveUpdated(p, change(f, next[p], l?.status === 'done' ? l.match : undefined))
      }
      return next
    })

  /** What a file's folder does now: as its other checked files do, or as it last said when this is the only one. */
  const isFolderMovingFor = (path: string) => {
    const others = checked.filter((f) => f.path !== path && parentDir(f.path) === parentDir(path) && !edits[f.path].moveChoice)
    return others.length ? others.some((f) => edits[f.path].isFolderMoving) : edits[path]?.isFolderMoving
  }

  /** Sets whether one file moves, whatever its folder does. Undefined goes back to doing what the folder does. */
  const setMoveChoice = (path: string, choice: MoveChoice | undefined) => {
    const isFolderMoving = isFolderMovingFor(path)
    if (choice) moveChoices.current.set(path.toLowerCase(), choice)
    else moveChoices.current.delete(path.toLowerCase())
    if (dismissed.current.get(path.toLowerCase()) === 'stay') setDismissed(new Map([...dismissed.current].filter(([p]) => p !== path.toLowerCase())))
    updateWith([path], (_f, edit, match) => withFolderMove({ path, edit: { ...edit, moveChoice: choice }, match, opts: moveOpts, isFolderMoving }))
  }
  /** Ticks or unticks one file in the folder panel's move table. The same answer as the folder's needs no choice of its own. */
  const setMoving = (path: string, isMoving: boolean) =>
    setMoveChoice(path, isMoving === !!isFolderMovingFor(path) ? undefined : isMoving ? 'move' : 'stay')

  /** Move or Don't move in a file's own panel. A special left with its season only moves by itself when Move is picked. */
  const setFileMoving = (path: string, isMoving: boolean) => {
    if (edits[path]?.specialHome === undefined) setMoving(path, isMoving)
    else setMoveChoice(path, isMoving ? 'move' : undefined)
  }
  /** Hides "Not found on TMDB" for a file that's meant to have no match. Looking it up again, as a rescan does, brings it back. */
  const dismissNoMatch = (path: string) =>
    setLookups((all) => {
      const l = all[path]
      return l?.status === 'done' ? { ...all, [path]: { ...l, isDismissed: true } } : all
    })
  /** Hides the tip under Folder, also after a restart. A file that's recommended to move stays put from then on. */
  const dismissTip = (path: string) => {
    const isOptional = edits[path]?.specialHome !== undefined
    if (isOptional) updateEdit(path, (e) => ({ ...e, isTipDismissed: true }))
    else setMoveChoice(path, 'stay')
    setDismissed(new Map([...dismissed.current, [path.toLowerCase(), isOptional ? 'tip' : 'stay']]))
  }
  /** The folder's Specials row. A new answer brings back tips dismissed under the old one. */
  const setSpecialsLeft = (paths: string[], isLeft: boolean) => {
    updateWith(paths, (_f, e) => ({ ...e, isSpecialLeft: isLeft, isTipDismissed: undefined }))
    const changed = new Set(paths.map((p) => p.toLowerCase()))
    setDismissed(new Map([...dismissed.current].filter(([p, what]) => what === 'stay' || !changed.has(p))))
  }

  /** Drops a file's own name or field choices, so it does what the other files in its folder do. */
  const followFolder = (path: string, what: 'name' | 'fields') => {
    const isOwn = (e: FileEdit) => (what === 'name' ? !!e.isNameOwn : Object.values(e.fields).some((f) => f?.isOwn))
    const others = files.filter((f) => f.path !== path && parentDir(f.path) === parentDir(path) && edits[f.path] && !locked.has(f.path) && !isOwn(edits[f.path]))
    const other = others.find((f) => edits[f.path].isIncluded) ?? others[0]
    const follow = what === 'name' ? followFolderName : followFolderFields
    updateWith([path], (file, edit, match) => follow({ file, edit, match, sibling: other && edits[other.path] }))
  }

  const setLocks = async (paths: string[], shouldLock: boolean) => {
    if (!paths.length) return
    try {
      await window.api.setLocks(paths, shouldLock)
    } catch (err) {
      setLockNote(`Couldn't ${shouldLock ? 'lock' : 'unlock'}: ${errorText(err)}`)
      return
    }
    setLocked((cur) => {
      const next = new Set(cur)
      for (const p of paths) {
        if (shouldLock) next.add(p)
        else next.delete(p)
      }
      return next
    })
    if (shouldLock) {
      updateEdits(paths, (e) => ({ ...e, isIncluded: false, isCheckPicked: true }))
      setLockNote(`${paths.length} file${paths.length === 1 ? '' : 's'} locked.`)
    } else {
      setLockNote(undefined)
      // Unlocked files that were never looked up get matched now.
      for (const f of files) if (paths.includes(f.path) && !lookups[f.path]) void runLookup(f)
    }
  }

  /** After importing locks, check the loaded files again. */
  const refreshLocks = async () => setLocked(new Set(await window.api.lockStatus(files.map((f) => f.path))))

  const [theme, setTheme] = useState<Theme>(initialTheme)
  useEffect(() => applyTheme(theme), [theme])

  /**
   * Applies the confirmed changes behind a blocking dialog, then reads the folder (or picked files)
   * again so the list shows what's really on disk, at the folders' new paths if they moved.
   */
  const applyChanges = () => {
    const items = reviewItems
    setReviewing(undefined)
    attempt.current = undefined
    void applyItemsNow(items)
  }

  /** Applies these, as a first go or (with an `attempt` going) as another try at what's left of it. */
  const applyItemsNow = async (items: ApplyItem[]) => {
    applyItems.current = items
    applying.current = true
    setRun({ phase: 'applying', progress: { done: 0, total: items.length }, folders: [] })
    let outcome: ApplyOutcome
    try {
      outcome = await window.api.apply(items)
    } catch (err) {
      outcome = { results: items.map((i) => ({ path: i.path, isOk: false, error: errorText(err), reason: 'other' })), folders: [] }
    } finally {
      applying.current = false
    }
    const before = attempt.current
    const join = (earlier: Applied): Applied => ({ items: earlier.items, results: mergeResults(earlier.results, outcome.results), folders: [...earlier.folders, ...outcome.folders] })
    const now: Applied = { items, results: outcome.results, folders: outcome.folders }
    const next: Attempt = {
      whole: before ? join(before.whole) : now,
      unlisted: before?.unlisted ? join(before.unlisted) : now,
      notes: before?.notes ?? [],
      extras: before?.extras ?? [],
      nowShowing: before?.nowShowing,
    }
    attempt.current = next
    try {
      await finishApplying(next, outcome)
    } catch (err) {
      // The files are done, so the dialog still has to say so and close.
      showReport({ attempt: next, list: files, notes: [`The changes couldn't be checked: ${errorText(err).replace(/\.$/, '')}. Click Rescan to see what's on disk.`] })
    }
  }

  /** Puts the result of everything applied so far in the dialog. `byPath` has the files as read back, if they were. */
  const showReport = ({ attempt: { whole, notes: extraNotes, extras: extrasDone, nowShowing }, list, byPath, notes = [] }: { attempt: Attempt; list: MediaFile[]; byPath?: Map<string, MediaFile>; notes?: string[] }) => {
    const itemOf = new Map(whole.items.map((i) => [i.path, i]))
    /** The file as the list has it now, which is what the next try has to go by. */
    const listed = (r: ApplyResult) => {
      const paths = [pathNow(r).toLowerCase(), r.path.toLowerCase()]
      return list.find((f) => f.path.toLowerCase() === paths[0]) ?? list.find((f) => f.path.toLowerCase() === paths[1])
    }
    const problems: ApplyProblem[] = []
    const retry: ApplyItem[] = []
    const good: { item: ApplyItem; result: ApplyResult }[] = []
    for (const result of whole.results) {
      const item = itemOf.get(result.path)
      if (!item) continue
      const file = listed(result)
      // What was reported as done has to be there when it's read back. A .nfo with a warning is already known not to be.
      const missing = byPath && result.isOk ? missingChanges({ item: result.warning ? { ...item, nfo: undefined } : item, file: byPath.get(pathNow(result).toLowerCase()) }) : []
      const hasFailed = !result.isCancelled && (!result.isOk || !!result.reason)
      if (hasFailed || missing.length) {
        problems.push({
          name: baseName(pathNow(result)),
          openPath: file?.path,
          error: missing.length ? `Not everything was there when it was read back. ${missing.join(' ')}` : (result.reason && result.isOk ? result.warning : result.error) ?? 'It failed without saying why.',
          isMissing: missing.length > 0,
          needsFix: !missing.length && result.reason === 'fix',
          parts: missing.length ? [] : partsOf(item, result.isMovedWithFolder).map((id) => ({ id, isDone: !!result.done?.includes(id) })),
        })
      }
      if (missing.length || result.isCancelled || (hasFailed && result.reason !== 'fix')) {
        const again = remainingItem({ item, result, isRedo: missing.length > 0 })
        // The list's spelling of the path, so the result is matched to its file.
        retry.push({ ...again, path: file && file.path.toLowerCase() === again.path.toLowerCase() ? file.path : again.path })
      }
      if (!missing.length) good.push({ item, result })
    }
    const changes = describeChanges(good)
    changes.push(...describeExtras(extrasDone))
    const known = byPath ? [...byPath.values()].map((f) => f.path) : whole.results.map(pathNow)
    setRun((r) => r && {
      ...r,
      phase: 'done',
      report: {
        total: whole.items.length,
        changes,
        problems,
        retry,
        stopped: whole.results.filter((x) => x.isCancelled).length,
        notes: [...whole.results.flatMap((x) => (x.isOk && x.warning && !x.reason ? [`${baseName(pathNow(x))}: ${x.warning}`] : [])), ...extraNotes, ...notes],
        folders: whole.folders.map((f) => ({ ...f, // Counted wherever they are now: a folder can move out of the one being shown.
          found: known.filter((p) => isInFolder(p, f.to)).length })),
        nowShowing,
      },
    })
  }

  /** After applying: copies theme music and backdrops, reads everything again, and checks it for the dialog. */
  const finishApplying = async (current: Attempt, outcome: ApplyOutcome) => {
    // The list still has the files as they were before these, which can be more than one try.
    const { results: res, folders } = current.unlisted ?? current.whole
    const isOffline = outcome.results.some((r) => r.reason === 'offline')
    // Theme music and backdrops wait if the user stops partway, or if a video of their folder couldn't be
    // moved: they'd land in the folder it was supposed to leave.
    const wasMoving = new Set(current.whole.items.filter((i) => i.move).map((i) => i.path))
    const stuck = new Set(res.filter((r) => !r.isOk && !r.done?.includes('move') && !r.isMovedWithFolder && wasMoving.has(r.path)).map((r) => r.path))
    const isWaiting = (ex: PickedExtras) => !!outcome.isCancelled || isOffline || ex.videos.some((v) => stuck.has(v.path))
    const extrasToAdd = pickedExtras.filter((ex) => !isWaiting(ex))
    const extrasLeft = pickedExtras.filter(isWaiting)
    // Only said about this try: the next one may add them.
    const waitingNotes = extrasLeft.length && !outcome.isCancelled && !isOffline ? [`Themes and backdrops for ${extrasLeft.map((ex) => baseName(ex.dir)).join(', ')} wait until the videos there have moved.`] : []

    const isUntouched = !folders.length && !extrasToAdd.length && !res.some((r) => r.isOk || r.newPath || r.done?.length)
    if (isUntouched || isOffline) {
      // Nothing to read again, or no drive to read it from: that would only empty the list.
      if (isUntouched) current.unlisted = undefined
      showReport({ attempt: current, list: files, notes: isUntouched ? waitingNotes : ['The list still shows the files as they were. If you click Done, use Rescan once the drive is back.'] })
      return
    }

    // Where a path is now: through any folder that moved as a whole, or the video's own new path.
    const newPathOf = new Map(res.filter((r) => r.newPath).map((r) => [r.path, r.newPath!]))
    const throughFolders = (p: string) => {
      for (const f of folders) {
        if (isInFolder(p, f.from)) return f.to + p.slice(f.from.length)
      }
      return p
    }
    const nowAt = (p: string) => newPathOf.get(p) ?? throughFolders(p)
    /** Where a picture is now: one named after a video, like "Akira-backdrop.jpg", went along with its new name. */
    const withItsVideo = (p: string) => {
      const others = files.filter((f) => parentDir(f.path) === parentDir(p)).map((f) => baseName(f.path))
      for (const [from, to] of newPathOf) {
        const name = parentDir(from) === parentDir(p) && companionName({ name: baseName(p), oldName: baseName(from), newName: baseName(to), otherVideos: others })
        if (name) return joinPath(parentDir(to) ?? '', name)
      }
      return throughFolders(p)
    }
    /** A theme or backdrop change, with its files where they are now. */
    const followed = (p: ExtraPick): ExtraPick => ({ ...p, path: p.path && throughFolders(p.path), removes: p.removes && withItsVideo(p.removes), renames: p.renames && withItsVideo(p.renames) })

    // A file's own Move choice follows it to its new name or folder.
    for (const r of res) {
      const choice = moveChoices.current.get(r.path.toLowerCase())
      if (!choice || !r.newPath) continue
      moveChoices.current.delete(r.path.toLowerCase())
      moveChoices.current.set(r.newPath.toLowerCase(), choice)
    }

    // Theme music and backdrops go where the folder's videos ended up.
    if (extrasToAdd.length) {
      setRun((r) => r && { ...r, phase: 'extras' })
      const steps = extrasToAdd.map(({ dir, level, videos, picks }) => ({
        dir: extrasHome({ dir, level, videos, whereIs: nowAt }),
        picks: picks.map(followed),
      }))
      const { done, warnings } = await window.api.applyExtras(steps).catch((err) => ({ done: [], warnings: [`Themes and backdrops weren't changed: ${errorText(err)}`] }))
      current.extras = [...current.extras, ...done]
      current.notes = [...current.notes, ...warnings]
    }

    // Every file keeps its check, match and edits. The ones just applied only drop what's now done.
    const resultOf = new Map(res.map((r) => [r.path, r]))
    /** Files whose move is done, on this try or an earlier one, by where they are now. */
    const moved = new Set(current.whole.results.filter((r) => r.isMovedWithFolder || r.done?.includes('move')).map((r) => pathNow(r).toLowerCase()))
    const movedTo = new Map(files.map((f) => [f.path.toLowerCase(), nowAt(f.path).toLowerCase()]))
    if (dismissed.current.size) setDismissed(new Map([...dismissed.current].map(([p, what]) => [movedTo.get(p) ?? p, what])))
    // Files still being looked up have no edit yet: their choices are the ones from before the last scan.
    const choices = new Map([...earlierEdits.current, ...Object.entries(edits)].map(([p, edit]) => [nowAt(p).toLowerCase(), edit]))
    const readAgain = async (src: Source): Promise<MediaFile[]> => {
      const kept: ScanMemory['kept'] = new Map()
      for (const f of files) {
        const l = lookups[f.path]
        const edit = edits[f.path]
        if (l?.status !== 'done' || !edit) continue
        const path = nowAt(f.path)
        const r = resultOf.get(f.path)
        if (!r?.isOk) {
          kept.set(path.toLowerCase(), { match: l.match, isDismissed: l.isDismissed, edit: withFolderMove({ path, edit, match: l.match, opts: moveOpts }) })
          continue
        }
        // Applying it settles an uncertain match.
        const match: Match = l.match.confidence === 'check' ? { ...l.match, confidence: 'high', note: undefined } : l.match
        const next = afterApplying({ file: { ...f, path, name: baseName(path) }, edit, match, isNfoWritten: !r.warning })
        // Its move is done, so from here it's up to the defaults again.
        const isFolderMoving = moved.has(path.toLowerCase()) ? startedWith.current.isMoving : edit.isFolderMoving
        kept.set(path.toLowerCase(), { match, isDismissed: l.isDismissed, edit: withFolderMove({ path, edit: next, match, opts: moveOpts, isFolderMoving }) })
      }
      return scan(src, { kept, choices, extras: Object.fromEntries(extrasLeft.map(({ dir, picks }) => [throughFolders(dir), picks.map(followed)])) })
    }

    // Read everything again. A source folder that was itself renamed is opened at its new path.
    setRun((r) => r && { ...r, phase: 'rescanning' })
    const folderBefore = selectedFolder
    let next: Source | undefined = source
    // Folders added from a series' panel are followed too, and so are videos that left a folder in the list.
    const addedNow = source?.added?.map(throughFolders)
    const isListed = (path: string) =>
      (source?.kind === 'folder' && isInFolder(path, throughFolders(source.path))) || (source?.kind === 'files' && source.paths.some((p) => nowAt(p) === path)) || !!addedNow?.some((dir) => isInFolder(path, dir))
    const leftFor = addedNow ? res.flatMap((r) => (r.isOk && r.newPath && !isListed(r.newPath) ? (parentDir(r.newPath) ?? []) : [])) : []
    const added = addedNow && [...new Set([...addedNow, ...leftFor])]
    if (source?.kind === 'folder') next = { kind: 'folder', path: throughFolders(source.path), added }
    if (source?.kind === 'files') next = { kind: 'files', paths: source.paths.map((p) => newPathOf.get(p) ?? throughFolders(p)), added }
    let found = next ? await readAgain(next) : []
    // Videos moved one by one out of the folder that was open: follow them if they all went to one place.
    if (next?.kind === 'folder' && !found.length) {
      const dests = [...new Set(res.filter((r) => r.isOk && r.newPath).map((r) => parentDir(r.newPath!) ?? ''))]
      if (dests.length === 1 && dests[0]) {
        next = { kind: 'folder', path: dests[0] }
        found = await readAgain(next)
      }
    }
    // Everything left the opened folder, but the added ones have videos: the first of those takes its place.
    const hasVideos = (dir: string) => found.some((f) => isInFolder(f.path, dir))
    if (next?.kind === 'folder' && next.added && found.length && !hasVideos(next.path)) {
      const [path, ...added] = next.added.filter(hasVideos)
      if (path) next = { kind: 'folder', path, added }
    }
    if (next) {
      setSource(next)
      if (next.kind === 'folder') localStorage.setItem(LAST_FOLDER_KEY, next.path)
    }
    // Keep the folder panel open on the same folder, at its new path.
    const panel = folderBefore !== undefined ? throughFolders(folderBefore) : undefined
    if (panel !== undefined && found.some((f) => isInFolder(parentDir(f.path) ?? '', panel))) setSelectedFolder(panel)
    // And the same file selected, under its new name.
    const file = selected && found.find((f) => f.path.toLowerCase() === nowAt(selected).toLowerCase())
    if (file) setSelected(file.path)

    current.unlisted = undefined
    // Said only when the list moved somewhere the renamed folders don't already show.
    const isSamePlace = next?.kind === 'folder' && source?.kind === 'folder' && next.path === source.path
    if (next?.kind === 'folder' && !isSamePlace && !folders.some((f) => f.to === next.path)) current.nowShowing = next.path

    // Every change that was reported as done is checked on disk. Videos that left the folder being
    // shown aren't in the rescan, so those are read on their own.
    const byPath = new Map(found.map((f) => [f.path.toLowerCase(), f]))
    const elsewhere = current.whole.results.filter((r) => (r.isOk || r.newPath) && !byPath.has(pathNow(r).toLowerCase())).map(pathNow)
    if (elsewhere.length) for (const f of await window.api.readFiles(elsewhere)) byPath.set(f.path.toLowerCase(), f)
    showReport({ attempt: current, list: found, byPath, notes: waitingNotes })
  }

  /** Stops applying. The file in progress is let go unchanged, the rest aren't started, then the folder is read again. */
  const stopApplying = () => {
    setRun((r) => r && { ...r, isStopping: true })
    void window.api.cancelApply()
  }

  const selectedFile = files.find((f) => f.path === selected)
  // A folder's panel covers the folder and everything below it; a file's panel only its own folder.
  const folderFiles = selectedFolder !== undefined ? files.filter((f) => isInFolder(parentDir(f.path) ?? '', selectedFolder)) : []
  const siblingDir = selectedFile ? parentDir(selectedFile.path) : undefined
  /** Files a folder's new match goes to. Locked ones can't be changed. */
  const matchable = folderFiles.filter((f) => !locked.has(f.path))
  const listedFolders = folderRows(files, (f) => targetOf(f.path))
  const seasonsIn = (dir: string) => listedFolders.find((f) => f.dir === dir)?.seasons ?? []
  /** The videos that decide what a folder's theme is for: a season's own, everything in a series. */
  const placedIn = (list: MediaFile[]) => list.map((f) => ({ path: f.path, target: targetOf(f.path) }))
  const levelOf = (dir: string) => extrasLevel({ dir, videos: placedIn(files.filter((f) => parentDir(f.path) === dir)), hasSeasons: seasonsIn(dir).length > 0 })
  const pickedExtras: PickedExtras[] = Object.entries(extras).map(([dir, picks]) => {
    const level = levelOf(dir) ?? 'folder'
    return { dir, level, picks, videos: placedIn(files.filter((f) => (level === 'series' ? isInFolder(f.path, dir) : parentDir(f.path) === dir))) }
  })
  const setPicks = (dir: string, picks: ExtraPick[]) =>
    setExtras((all) => {
      const { [dir]: _old, ...rest } = all
      return picks.length ? { ...rest, [dir]: picks } : rest
    })
  // What's in the open folder, read again after a scan and when the app comes back to the front.
  const [foundExtras, setFoundExtras] = useState<{ dir: string; found: FoundExtras }>()
  useEffect(() => {
    if (selectedFolder === undefined) return
    let isLive = true
    const read = () =>
      void window.api.readExtras(selectedFolder).then(
        (found) => isLive && setFoundExtras({ dir: selectedFolder, found }),
        () => isLive && setFoundExtras({ dir: selectedFolder, found: { theme: [], backdrops: [], images: [], isUnreadable: true } }),
      )
    read()
    window.addEventListener('focus', read)
    return () => {
      isLive = false
      window.removeEventListener('focus', read)
    }
  }, [selectedFolder, files])
  const extrasPlace = (dir: string): ExtrasPlace => ({
    dir,
    level: levelOf(dir),
    season: seasonsIn(dir).length ? undefined : placedIn(files.filter((f) => parentDir(f.path) === dir)).find((v) => v.target?.season !== undefined)?.target?.season,
    found: foundExtras?.dir === dir ? foundExtras.found : undefined,
    picks: extras[dir] ?? [],
    onPicks: (picks) => setPicks(dir, picks),
    isBusy: !!reviewing || !!run,
  })
  /** Whether a whole folder was scanned. One with only some files picked wasn't. */
  const isScanned = (dir: string) => {
    const isWhole = source?.kind === 'folder' && (source.path.toLowerCase() === dir.toLowerCase() || (isRecursive && isInFolder(dir, source.path)))
    return isWhole || !!source?.added?.some((d) => d.toLowerCase() === dir.toLowerCase())
  }
  /** A series whose videos are all in its season folders. */
  const isSeriesOpen = selectedFolder !== undefined && seasonsIn(selectedFolder).length > 0 && !folderFiles.some((f) => parentDir(f.path) === selectedFolder)

  return (
    <div className="app">
      <header className="toolbar" inert={!!run}>
        <button className="btn" onClick={chooseFolder}>
          Choose folder
        </button>
        <button className="btn" onClick={chooseFiles}>
          Choose files
        </button>
        <span className="path" title={source?.kind === 'files' ? source.paths.join('\n') : source?.path}>
          {sourceLabel(source)}
        </span>
        <label className={source?.kind === 'files' ? 'check disabled' : 'check'} title={source?.kind === 'files' ? 'Only applies to folders' : undefined}>
          <input type="checkbox" checked={isRecursive} disabled={source?.kind === 'files'} onChange={(e) => setIsRecursive(e.target.checked)} />
          Include subfolders
        </label>
        <button className="btn" disabled={!source || isScanning} onClick={rescan}>
          {isScanning ? 'Scanning…' : 'Rescan'}
        </button>
        <button
          className="btn ghost"
          onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? '☀ Light mode' : '☾ Dark mode'}
        </button>
        <button className="btn ghost" onClick={() => setIsSettingsOpen(true)}>
          Settings
        </button>
      </header>

      <main className="body" inert={!!run}>
        <FileList
          files={files}
          folders={listedFolders}
          lookups={lookups}
          edits={edits}
          locked={locked}
          problems={problems}
          done={done}
          isOnlyProblems={isOnlyProblems}
          onOnlyProblems={setIsOnlyProblems}
          selected={selected}
          selectedFolder={selectedFolder}
          moveOpts={moveOpts}
          isScanning={isScanning}
          hasFolder={!!source}
          onSelect={openFile}
          onSelectFolder={setSelectedFolder}
          onToggle={toggleInclude}
          onToggleMany={(paths, isIncluded) => updateEdits(paths, (e) => ({ ...e, isIncluded, isCheckPicked: true }))}
        />
        <section className="detail">
          {selectedFolder !== undefined && isSeriesOpen ? (
            <SeriesPanel
              key={selectedFolder}
              seasons={seasonsIn(selectedFolder).map((dir) => ({ dir, files: files.filter((f) => parentDir(f.path) === dir) }))}
              lookups={lookups}
              edits={edits}
              locked={locked}
              moveOpts={moveOpts}
              extras={extrasPlace(selectedFolder)}
              countIn={(dir) => files.filter((f) => isInFolder(f.path, dir)).length}
              isScanned={isScanned}
              isScanning={isScanning}
              onScan={addFolders}
              onOpenFolder={setSelectedFolder}
              onUpdate={updateWith}
            />
          ) : selectedFolder !== undefined && folderFiles.length ? (
            <FolderPanel
              key={selectedFolder}
              dir={selectedFolder}
              files={folderFiles}
              lookups={lookups}
              edits={edits}
              locked={locked}
              moveOpts={moveOpts}
              onMoveOpts={setMoveOpts}
              startingPattern={startedWith.current.pattern}
              problems={problems}
              onOpenFile={openFile}
              extras={extrasPlace(selectedFolder)}
              onUpdate={updateWith}
              onMoving={setMoving}
              onFollowFolder={(paths) => paths.forEach((p) => setMoveChoice(p, undefined))}
              onSpecials={setSpecialsLeft}
              onChangeMatch={() => setMatchFor({ file: matchable[0], group: matchable })}
            />
          ) : selectedFile ? (
            <DetailPane
              file={selectedFile}
              problem={problems.get(selectedFile.path)}
              lookup={lookups[selectedFile.path]}
              edit={edits[selectedFile.path]}
              isLocked={locked.has(selectedFile.path)}
              onLock={(shouldLock) => void setLocks([selectedFile.path], shouldLock)}
              onFollowFolder={(what) => followFolder(selectedFile.path, what)}
              partsLeft={partsWithoutNfo.filter((f) => f.path !== selectedFile.path && parentDir(f.path) === siblingDir).length}
              onNfoForParts={() => turnOnNfo([selectedFile, ...partsWithoutNfo.filter((f) => parentDir(f.path) === siblingDir)])}
              onChange={(change) => updateEdit(selectedFile.path, change)}
              folderStatus={folderStatus({ group: files.filter((f) => parentDir(f.path) === parentDir(selectedFile.path)), lookups, edits, opts: moveOpts })}
              moveOpts={moveOpts}
              movingHere={pending.flatMap((i) => (i.move && parentDir(i.path) === siblingDir ? [{ path: i.path, move: i.move }] : []))}
              onMoving={(isMoving) => setFileMoving(selectedFile.path, isMoving)}
              onDismissTip={() => dismissTip(selectedFile.path)}
              onDismissNoMatch={() => dismissNoMatch(selectedFile.path)}
              onChangeMatch={() => setMatchFor({ file: selectedFile })}
              onRetry={() => runLookup(selectedFile)}
            />
          ) : (
            <div className="empty">
              <h2>{isScanning ? 'Scanning…' : scanError ? "Couldn't open this" : source ? 'No video files found' : 'Choose a folder or files to start'}</h2>
              <p>
                {isScanning
                  ? 'Reading the videos and what they have now.'
                  : scanError
                  ? scanError
                  : source
                  ? source.kind === 'folder'
                    ? 'Try including subfolders, or pick a different folder.'
                    : "The files you picked were moved, renamed or aren't videos."
                  : 'Pick a folder of movies or episodes, or choose single files. Nothing changes until you apply.'}
              </p>
            </div>
          )}
        </section>
      </main>

      <footer className="actionbar" inert={!!run}>
        <span className="muted">
          {/* Progress shows in the apply dialog, not here as well. */}
          {lockNote ?? `${checked.length} of ${files.length} files checked${checked.length ? `: ${changeSummary}` : ''}${locked.size ? ` · ${files.filter((f) => locked.has(f.path)).length} locked` : ''}`}
        </span>
        <span className="attribution">This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
        <button
          className="btn"
          disabled={!lockable.length || !!progress}
          title="Stops the app from changing the checked files."
          onClick={() => void setLocks(lockable.map((f) => f.path), true)}
        >
          {lockable.length === 1 ? 'Lock 1 file' : `Lock ${lockable.length} files`}
        </button>
        <button className="btn primary" disabled={(!checked.length && !pickedExtras.length) || !!progress} onClick={() => openReview()}>
          Review and apply
        </button>
      </footer>

      {isSettingsOpen && token && (
        <SettingsDialog
          status={token}
          onClose={() => setIsSettingsOpen(false)}
          onChanged={() => void window.api.tokenStatus().then(setToken)}
          onLocksChanged={() => void refreshLocks()}
          defaults={defaults}
          onDefaults={saveDefaults}
        />
      )}
      {matchFor && (
        <MatchDialog
          file={matchFor.file}
          sameShow={
            matchFor.group ??
            files.filter((f) => !locked.has(f.path) && f.parsed.kind === matchFor.file.parsed.kind && f.parsed.title.toLowerCase() === matchFor.file.parsed.title.toLowerCase())
          }
          isWholeFolder={!!matchFor.group}
          onClose={() => setMatchFor(undefined)}
          onPick={(targets, override) => {
            setMatchFor(undefined)
            for (const f of targets) {
              // Several files each keep their own episode number; a season picked for all of them still applies.
              const own = targets.length > 1 ? { ...override, episode: undefined } : override
              void runLookup(f, own)
            }
          }}
        />
      )}
      {run && (
        <ApplyDialog
          phase={run.phase}
          progress={run.progress}
          folders={run.folders}
          current={run.current}
          isStopping={!!run.isStopping}
          onStop={stopApplying}
          report={run.report}
          onRetry={() => run.report && void applyItemsNow(run.report.retry)}
          onOpenFile={(path) => {
            setRun(undefined)
            openFile(path)
          }}
          onClose={() => setRun(undefined)}
        />
      )}
      {reviewing && (
        <ConfirmDialog
          items={reviewItems}
          current={new Map(files.map((f) => [f.path, f.current]))}
          unchanged={[...reviewing].filter((p) => !reviewItems.some((i) => i.path === p)).length}
          extras={pickedExtras}
          targets={new Map(reviewItems.map((i) => [i.path, targetOf(i.path)]))}
          partsWithoutNfo={reviewParts.length}
          onNfoForParts={() => turnOnNfo(reviewParts)}
          spotConflicts={reviewSpots.length}
          onKeepFirstSpots={() => updateWith(reviewSpots.map((f) => f.path), withFirstSpot)}
          onCancel={() => setReviewing(undefined)}
          onConfirm={applyChanges}
        />
      )}
    </div>
  )
}

export default App
