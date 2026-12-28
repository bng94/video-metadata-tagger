// The right-hand panel for a series folder whose videos are all in season folders: every folder it has
// on disk, whether the season folders get a new name, and the themes and backdrops of the series itself.
// Folders that aren't in the list are only shown by name, until the user asks to scan them.
// Everything else is set in each season's own panel.

import { useEffect, useState, type ReactNode } from 'react'
import { baseName, parentDir, type MoveOptions } from '@shared/library'
import type { FolderMovePlan, FolderMoveRequest, Match, MediaFile } from '@/types'
import { moveTarget, type FileEdit, type LookupState } from '@utils/edits'
import { folderMovePlaces, folderStatus, withFolderMove } from '@utils/folders'
import Segmented from '@components/ui/Segmented'
import SettingRow from '@components/ui/SettingRow'
import ViewButton from '@components/ui/ViewButton'
import ExtrasRows, { type ExtrasPlace } from './ExtrasRows'
import ScanFolderDialog from './ScanFolderDialog'

export interface SeasonFolder {
  dir: string
  /** The videos directly in it. */
  files: MediaFile[]
}

interface SeriesPanelProps {
  seasons: SeasonFolder[]
  lookups: Record<string, LookupState>
  edits: Record<string, FileEdit>
  locked: Set<string>
  moveOpts: MoveOptions
  extras: ExtrasPlace
  /** How many listed videos are in a folder or below it. */
  countIn: (dir: string) => number
  /** Whether a whole folder was scanned, and not just some of its files picked. */
  isScanned: (dir: string) => boolean
  isScanning: boolean
  /** Adds folders to the list. Gives back the ones that couldn't be opened. */
  onScan: (dirs: string[]) => Promise<string[]>
  onOpenFolder: (dir: string) => void
  /** Changes the edits of these files. */
  onUpdate: (paths: string[], change: (file: MediaFile, edit: FileEdit, match?: Match) => FileEdit) => void
}

type NameMode = 'keep' | 'rename'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const SeriesPanel = ({ seasons, lookups, edits, locked, moveOpts, extras, countIn, isScanned, isScanning, onScan, onOpenFolder, onUpdate }: SeriesPanelProps) => {
  const onDisk = useSubfolders(extras.dir, seasons.map((s) => s.dir).join('|'))
  /** The folders the scan dialog asks about. */
  const [asking, setAsking] = useState<string[]>()
  const [failed, setFailed] = useState<string[]>([])
  const matchOf = (f: MediaFile) => {
    const l = lookups[f.path]
    return l?.status === 'done' ? l.match : undefined
  }
  const requests = seasons.map(({ dir, files }) => ({
    dir,
    items: files.flatMap((f) => {
      const edit = edits[f.path]
      const move = edit?.isIncluded && !locked.has(f.path) && edit.moveChoice !== 'stay' ? moveTarget({ edit, match: matchOf(f), opts: moveOpts }) : undefined
      return move ? [{ path: f.path, move }] : []
    }),
  }))
  const plans = useMovePlans(requests)

  const rows = seasons.map(({ dir, files }, i) => {
    const plan = plans[dir]
    const status = folderStatus({ group: files, lookups, edits, opts: moveOpts })
    const paths = requests[i].items.map((item) => item.path)
    const isRenamable = status?.status !== 'matches' && !!plan?.isWholeFolder && !!plan.to
    const isRenaming = isRenamable && paths.some((p) => edits[p].isFolderMoving)
    const isLooking = files.some((f) => lookups[f.path]?.status === 'loading')
    const others = status?.misplaced ? `${plural(status.misplaced, 'video')} ${status.misplaced === 1 ? 'belongs' : 'belong'} in another folder` : undefined
    const outcome = (): ReactNode => {
      if (isRenamable) {
        const places = folderMovePlaces(dir, plan.to!)
        const isInPlace = parentDir(plan.to!)?.toLowerCase() === parentDir(dir)?.toLowerCase()
        return <span className={isRenaming ? 'text-ok' : ''}>{isInPlace ? baseName(plan.to!) : `Moves to ${places.to}`}</span>
      }
      if (status?.status === 'matches') return <span className="muted">No change needed</span>
      if (files.every((f) => locked.has(f.path))) return <span className="muted">Locked</span>
      if (isLooking) return <span className="muted">Looking up…</span>
      if (!status) return <span className="muted">Not matched yet</span>
      if (!paths.length) return <span className="muted">Nothing checked</span>
      if (!plan) return <span className="muted">…</span>
      if (others) return <span className="text-warn">{others}</span>
      return plan.error || plan.reason ? <span className="text-warn">{plan.error ?? plan.reason}</span> : <span className="muted">No change needed</span>
    }
    return { dir, files, paths, isRenamable, isRenaming, outcome: outcome() }
  })
  const renamable = rows.filter((r) => r.isRenamable)
  const renaming = renamable.filter((r) => r.isRenaming)
  const mode: NameMode = renaming.length ? 'rename' : 'keep'
  const setMode = (next: NameMode) =>
    onUpdate(
      renamable.flatMap((r) => r.paths),
      (f, edit, match) => withFolderMove({ path: f.path, edit, match, opts: moveOpts, isFolderMoving: next === 'rename' }),
    )

  const videos = countIn(extras.dir)
  // Everything on disk, with each season that's in the list in its place.
  const isSame = (x: string, y: string) => x.toLowerCase() === y.toLowerCase()
  const others = (onDisk ?? []).filter((dir) => !rows.some((row) => isSame(row.dir, dir)))
  const folders = [...rows.map((row) => ({ dir: row.dir, row })), ...others.map((dir) => ({ dir, row: undefined }))].map((f) => ({ ...f, count: countIn(f.dir), isScanned: isScanned(f.dir) })).sort((x, y) =>
    baseName(x.dir).localeCompare(baseName(y.dir), undefined, { numeric: true }),
  )
  const unscanned = folders.filter((f) => !f.isScanned).map((f) => f.dir)
  const scannedCount = folders.length - unscanned.length
  const naming = !renamable.length ? 'None needs a new name.' : renaming.length ? `Renames ${renaming.length} when you apply.` : `${renamable.length} would get a new name in the Jellyfin layout.`
  const detail = unscanned.length
    ? `${plural(folders.length, 'folder')}, ${scannedCount} scanned. The app only changes files in the list.${renamable.length ? ` ${naming}` : ''}`
    : `${plural(folders.length, 'folder')}. ${naming}`
  const scan = async (dirs: string[]) => {
    setAsking(undefined)
    setFailed([])
    setFailed(await onScan(dirs))
  }

  return (
    <div className="pane folder-pane">
      <header className="dp-head">
        <div className="dp-head-text">
          <div className="dp-kicker">
            Series · {unscanned.length ? `${scannedCount} of ${folders.length} folders scanned` : plural(seasons.length, 'season')} · {plural(videos, 'video')}
          </div>
          <h2 className="dp-title">{baseName(extras.dir)}</h2>
          <div className="dp-from">{parentDir(extras.dir) ?? extras.dir}</div>
        </div>
        <div className="dp-head-actions">
          <ViewButton path={extras.dir} kind="folder" />
        </div>
      </header>
      <div className="panel-rows">
        <SettingRow
          name="Folders in this series"
          detail={detail}
          control={
            <div className="season-actions">
              {renamable.length > 0 && (
                <Segmented
                  label="Season folder names"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { id: 'keep', label: 'Keep names' },
                    { id: 'rename', label: 'Rename' },
                  ]}
                />
              )}
              {unscanned.length > 1 && (
                <button className="btn small" disabled={isScanning} onClick={() => setAsking(unscanned)}>
                  Scan all {unscanned.length}…
                </button>
              )}
            </div>
          }
        >
          <table className="fields compare season-table">
            <thead>
              <tr>
                <th>Folder</th>
                <th className="col-videos">Videos</th>
                <th>New name</th>
                <th className="col-view" aria-label="View" />
              </tr>
            </thead>
            <tbody>
              {folders.map(({ dir, row, count, isScanned }) => (
                <tr key={dir}>
                  <td>
                    {count ? (
                      <button className="link-btn" title="Opens this folder's panel" onClick={() => onOpenFolder(dir)}>
                        {baseName(dir)}
                      </button>
                    ) : (
                      <span className="muted">{baseName(dir)}</span>
                    )}
                  </td>
                  <td>{count || <span className="muted">-</span>}</td>
                  <td>{row ? row.outcome : <span className="muted">{count ? 'Not a season folder' : isScanned ? 'No videos in it' : 'Not scanned'}</span>}</td>
                  <td className="col-view">
                    {!isScanned && (
                      <button className="btn small" aria-label={`Scan ${baseName(dir)}`} disabled={isScanning} onClick={() => setAsking([dir])}>
                        Scan…
                      </button>
                    )}
                    <ViewButton path={dir} kind="folder" label="View" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {failed.length > 0 && <p className="small text-warn">{failed.map(baseName).join(', ')} couldn't be opened, so nothing was added from there.</p>}
        </SettingRow>
        <ExtrasRows {...extras} />
      </div>
      {asking && <ScanFolderDialog dirs={asking} onCancel={() => setAsking(undefined)} onConfirm={() => void scan(asking)} />}
    </div>
  )
}

/** The folders a series has on disk, read again when `key` changes and when the app comes back to the front. */
const useSubfolders = (dir: string, key: string): string[] | undefined => {
  const [found, setFound] = useState<string[]>()
  useEffect(() => {
    let isLive = true
    // While the drive is away, the panel keeps showing what it had.
    const read = () => void window.api.subfolders(dir).then((dirs) => isLive && setFound(dirs), () => undefined)
    read()
    window.addEventListener('focus', read)
    return () => {
      isLive = false
      window.removeEventListener('focus', read)
    }
  }, [dir, key])
  return found
}

/** Asks the main process, which can see what's on disk, whether each folder can move as one and to where. */
const useMovePlans = (requests: FolderMoveRequest[]): Record<string, FolderMovePlan> => {
  const [plans, setPlans] = useState<Record<string, FolderMovePlan>>({})
  const key = JSON.stringify(requests)
  useEffect(() => {
    let isLive = true
    const t = setTimeout(() => {
      for (const request of requests) {
        if (request.items.length) void window.api.folderMovePreview(request).then((plan) => isLive && setPlans((all) => ({ ...all, [request.dir]: plan })))
      }
    }, 150)
    return () => {
      isLive = false
      clearTimeout(t)
    }
    // key stands in for requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return plans
}

export default SeriesPanel
