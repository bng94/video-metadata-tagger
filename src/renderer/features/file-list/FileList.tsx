import { useState } from 'react'
import { baseName, type MoveOptions } from '@shared/library'
import type { MediaFile } from '@/types'
import type { FileEdit, LookupState } from '@utils/edits'
import type { Problem } from '@shared/problems'
import Segmented from '@components/ui/Segmented'
import { folderStatus, folderStatusText, type FolderRow } from '@utils/folders'

interface FileListProps {
  files: MediaFile[]
  /** The same files by folder, with a row for each series above its seasons. */
  folders: FolderRow[]
  lookups: Record<string, LookupState>
  edits: Record<string, FileEdit>
  locked: Set<string>
  /** What's off, by path. */
  problems: Map<string, Problem>
  /** Files with nothing left to do. */
  done: Set<string>
  /** Only the files that need review are listed. */
  isOnlyProblems: boolean
  onOnlyProblems: (isOn: boolean) => void
  selected?: string
  /** The folder whose panel is open, instead of a file. */
  selectedFolder?: string
  moveOpts: MoveOptions
  isScanning: boolean
  hasFolder: boolean
  onSelect: (path: string) => void
  onSelectFolder: (dir: string) => void
  onToggle: (path: string, isIncluded: boolean) => void
  onToggleMany: (paths: string[], isIncluded: boolean) => void
}

const Status = ({ lookup, problem, isDone }: { lookup?: LookupState; problem?: Problem; isDone: boolean }) => {
  if (!lookup || lookup.status === 'loading') return <span className="pill">Looking up…</span>
  if (problem) return <span className={problem.isBad ? 'pill bad' : 'pill warn'}>{problem.label}</span>
  // Its warning was dismissed.
  if (lookup.status === 'done' && lookup.match.confidence === 'none') return <span className="pill">No match</span>
  if (isDone) return <span className="pill ok" title="Its name, details and folder are all as planned.">Done</span>
  return <span className="pill" title="Found on TMDB, with changes left to apply.">Matched</span>
}

const FileList = (props: FileListProps) => {
  const { files, folders, lookups, edits, selected, selectedFolder, locked, problems, done, isOnlyProblems } = props
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  /** Can be checked: matched and not locked. While a new match is on its way, or failed, there's nothing to apply. */
  const isUsable = (f: MediaFile) => !!edits[f.path] && lookups[f.path]?.status === 'done' && !locked.has(f.path)
  /** Ticking a box here never reaches a file the filter hides. */
  const isShown = (f: MediaFile) => !isOnlyProblems || problems.has(f.path)
  const shown = files.filter(isShown)
  const allUsable = shown.filter(isUsable)
  const isOn = (f: MediaFile) => isUsable(f) && edits[f.path].isIncluded
  const allOn = allUsable.filter(isOn).length
  /** Every checked file, listed or not, so switching tabs never seems to lose one. */
  const totalOn = files.filter(isOn).length
  const checkHint = isOnlyProblems ? 'Checks or unchecks only the files listed here.' : undefined

  const toggleCollapsed = (dir: string) =>
    setCollapsed((cur) => {
      const next = new Set(cur)
      if (next.has(dir)) next.delete(dir)
      else next.add(dir)
      return next
    })

  return (
    <aside className="filelist">
      <div className="filelist-head">
        <label className="check" title={checkHint}>
          <input
            type="checkbox"
            checked={totalOn > 0 && totalOn === files.length}
            ref={(el) => {
              if (el) el.indeterminate = totalOn > 0 && totalOn < files.length
            }}
            disabled={!allUsable.length}
            onChange={() => props.onToggleMany(allUsable.map((f) => f.path), allOn < allUsable.length)}
          />
          {files.length ? `${totalOn} of ${files.length} checked` : props.isScanning ? 'Scanning…' : 'Videos'}
        </label>
        {files.length > 0 && (
          <Segmented
            label="Which files to list"
            value={isOnlyProblems ? 'problems' : 'all'}
            onChange={(id) => props.onOnlyProblems(id === 'problems')}
            options={[
              { id: 'all', label: `All ${files.length}` },
              { id: 'problems', label: `Needs review ${problems.size}`, isDisabled: !problems.size && !isOnlyProblems, title: problems.size ? undefined : 'Nothing needs review.' },
            ]}
          />
        )}
      </div>
      {isOnlyProblems && !shown.length && files.length > 0 && <p className="muted pad">Nothing needs review.</p>}
      <ul role="listbox" aria-label="Video files">
        {folders.map(({ dir, group, series, seasons }) => {
          const listed = group.filter(isShown)
          const isSelected = selectedFolder === dir
          // A series whose videos are all in its seasons, for its own theme and backdrops.
          if (!group.length) {
            if (!folders.some((f) => f.series === dir && f.group.some(isShown))) return null
            return (
              <li key={dir} className="group-block">
                <div role="option" aria-selected={isSelected} className={isSelected ? 'folder-row series-row selected' : 'folder-row series-row'} onClick={() => props.onSelectFolder(dir)} title={dir}>
                  <div className="row-text">
                    <span className="row-name">{baseName(dir)}</span>
                    <span className="row-sub">
                      Series · {seasons.length} season{seasons.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
              </li>
            )
          }
          if (!listed.length) return null
          const usable = listed.filter(isUsable)
          const on = usable.filter(isOn).length
          /** Checked in this folder, the ones the filter hides too. */
          const groupOn = group.filter(isOn).length
          const checkedNote =
            groupOn > on ? `${on ? `${on} checked, ${groupOn - on} more` : `${groupOn} checked`} under All` : on > 0 && on < listed.length ? `${on} checked` : undefined
          const status = folderStatus({ group, lookups, edits, opts: props.moveOpts })
          const isOpen = !collapsed.has(dir)
          return (
            <li key={dir} className={series ? 'group-block in-series' : 'group-block'}>
              <div
                role="option"
                aria-selected={isSelected}
                className={isSelected ? 'folder-row selected' : 'folder-row'}
                onClick={() => props.onSelectFolder(dir)}
                title={dir}
              >
                <button
                  className="chevron"
                  aria-label={isOpen ? 'Hide files' : 'Show files'}
                  aria-expanded={isOpen}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleCollapsed(dir)
                  }}
                >
                  {isOpen ? '▾' : '▸'}
                </button>
                <input
                  type="checkbox"
                  aria-label={`Include every file in ${baseName(dir)}`}
                  title={checkHint}
                  // Fully checked only when every video in it is, listed or not. Locked files and ones still being looked up count as not checked.
                  checked={groupOn > 0 && groupOn === group.length}
                  ref={(el) => {
                    if (el) el.indeterminate = groupOn > 0 && groupOn < group.length
                  }}
                  disabled={!usable.length}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => props.onToggleMany(usable.map((f) => f.path), on < usable.length)}
                />
                <div className="row-text">
                  <span className="row-name">{baseName(dir)}</span>
                  <span className={status && status.misplaced > 0 ? 'row-sub text-warn' : 'row-sub'}>
                    {listed.length < group.length ? `${listed.length} of ` : ''}
                    {group.length} video{group.length === 1 ? '' : 's'}
                    {checkedNote ? ` · ${checkedNote}` : ''}
                    {status ? ` · ${folderStatusText(status)}` : ''}
                  </span>
                </div>
              </div>
              {isOpen && (
                <ul>
                  {listed.map((f) => {
                    const edit = edits[f.path]
                    const lookup = lookups[f.path]
                    const problem = problems.get(f.path)
                    const isLocked = locked.has(f.path)
                    const isSel = f.path === selected && !selectedFolder
                    const classes = ['row', 'in-group', isSel && 'selected', isLocked && 'locked'].filter(Boolean).join(' ')
                    return (
                      <li key={f.path} role="option" aria-selected={isSel} className={classes} onClick={() => props.onSelect(f.path)}>
                        <input
                          type="checkbox"
                          aria-label={`Include ${f.name}`}
                          checked={isUsable(f) && !!edit?.isIncluded}
                          disabled={!isUsable(f)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => props.onToggle(f.path, e.target.checked)}
                        />
                        <div className="row-text">
                          <span className="row-name" title={f.name}>
                            {f.name}
                          </span>
                          <span className="row-sub">
                            {lookup?.status === 'done' ? lookup.match.label : f.parsed.kind === 'tv' ? 'TV episode' : f.parsed.kind === 'movie' ? 'Movie' : 'Unknown'}
                          </span>
                          {problem && <span className={problem.isBad ? 'row-why text-bad' : 'row-why text-warn'} title={problem.detail}>
                              {problem.text}
                            </span>}
                        </div>
                        {isLocked ? <span className="pill lock">Locked</span> : <Status lookup={lookup} problem={problem} isDone={done.has(f.path)} />}
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      {props.hasFolder && !files.length && !props.isScanning && <p className="muted pad">No video files found.</p>}
    </aside>
  )
}

export default FileList
