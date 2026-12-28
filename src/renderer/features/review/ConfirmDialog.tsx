import { useEffect, useRef, useState } from 'react'
import type { ApplyItem, FolderMovePlan, NameCheck, SharedName } from '@/types'
import { baseName, isInFolder, joinPath, parentDir, type MoveTarget } from '@shared/library'
import { extrasHome, type ExtraStep, type PickedExtras } from '@shared/extras'
import Dialog from '@components/ui/Dialog'
import MoveTable, { type MoveRow } from '@components/ui/MoveTable'
import { fieldChanges, isRenamed } from '@utils/describeItem'
import { folderMovePlaces, movePlaces } from '@utils/folders'
import type { FieldValues } from '@shared/fields'
import ExtrasTable from './ExtrasTable'
import ReviewTable from './ReviewTable'
import { useNfoChanges, type NfoChange } from './useNfoChanges'

interface ConfirmDialogProps {
  /** What applying will do to each checked file that changes, exactly as it will be sent. */
  items: ApplyItem[]
  /** What each file's details say now, by path. */
  current: Map<string, FieldValues>
  /** Checked files with nothing to change, which are left alone. */
  unchanged: number
  /** Theme music and backdrop videos to add, by folder. */
  extras: PickedExtras[]
  /** Each file's show or movie, by path, to find the rest of its series on disk. */
  targets: Map<string, MoveTarget | undefined>
  /** Checked parts of multi-part episodes that wouldn't get a clean .nfo title. */
  partsWithoutNfo: number
  onNfoForParts: () => void
  /** Checked specials whose .nfo has two spots, with neither picked. */
  spotConflicts: number
  onKeepFirstSpots: () => void
  onCancel: () => void
  onConfirm: () => void
}

type Filter = 'all' | 'renamed' | 'details' | 'nfo' | 'moved' | 'names'

const FILTERS: { id: Exclude<Filter, 'names'>; label: string; has: (i: ApplyItem) => boolean }[] = [
  { id: 'all', label: 'All', has: () => true },
  { id: 'renamed', label: 'Renamed', has: isRenamed },
  { id: 'details', label: 'Details', has: (i) => Object.keys(i.fields).length > 0 },
  { id: 'nfo', label: '.nfo', has: (i) => !!i.nfo },
  { id: 'moved', label: 'Moved', has: (i) => !!i.move },
]

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const NO_CHANGE = <span className="muted">No change</span>

const nfoAction = (item: ApplyItem) => (item.hasNfo ? 'Update' : 'Create')

/** A value cut off after a few lines, whole when pointed at. */
const LongText = ({ text, isNew }: { text: string; isNew?: boolean }) => (
  <div className={isNew ? 'long-text text-ok' : 'long-text'} title={text}>
    {text}
  </div>
)

const NfoLines = ({ change }: { change?: NfoChange }) => {
  if (!change) return <span className="muted">…</span>
  if (change.hasFailed) return <span className="text-warn">Couldn't be read</span>
  if (change.isLeftAlone) return <span className="text-warn">Left alone: not made for Jellyfin or Kodi</span>
  if (!change.added && !change.removed) return <span className="muted">Already up to date</span>
  return (
    <span className="diff-count">
      {change.added > 0 && <span className="text-ok">+{change.added}</span>} {change.removed > 0 && <span className="text-bad">-{change.removed}</span>}
    </span>
  )
}

/** 'Renamed to "Y"', 'Moves into "Show" as "Y"', or why its videos move one by one. */
const folderLine = (dir: string, plan: FolderMovePlan | undefined, videos: number): string => {
  if (!plan) return `${plural(videos, 'video')} ${videos === 1 ? 'moves' : 'move'} into Jellyfin folders`
  if (plan.error) return `Can't move: ${plan.error}`
  if (plan.isWholeFolder && plan.to) {
    const isRename = parentDir(plan.to)?.toLowerCase() === parentDir(dir)?.toLowerCase()
    return isRename ? `Renamed to "${baseName(plan.to)}"` : `Moves into "${baseName(parentDir(plan.to) ?? '')}" as "${baseName(plan.to)}"`
  }
  return `${videos} videos move one by one${plan.reason ? `: ${plan.reason}` : ''}`
}

/** What sharing a name means for these videos. */
const sharedLine = ({ kind, paths, taker }: SharedName): string => {
  if (kind === 'parting') return `Only one can keep the subtitles, .nfo and artwork they share. ${taker ? `${baseName(taker)} takes them.` : ''}`
  if (kind === 'elsewhere') return 'The same episode is in more than one folder, so Jellyfin may list it twice.'
  return `They ${paths.length === 2 ? 'both' : 'all'} use the same subtitles, .nfo and artwork, and Jellyfin may list the episode twice.`
}

const ConfirmDialog = ({ items, current, unchanged, extras, targets, partsWithoutNfo, onNfoForParts, spotConflicts, onKeepFirstSpots, onCancel, onConfirm }: ConfirmDialogProps) => {
  const [filter, setFilter] = useState<Filter>('all')
  const review = useRef<HTMLDivElement>(null)
  /** Opens a tab at its top, also from far down another one. */
  const showTab = (id: Filter) => {
    setFilter(id)
    const top = review.current?.offsetTop ?? 0
    const body = review.current?.parentElement
    if (body && body.scrollTop > top - body.offsetTop) body.scrollTop = top - body.offsetTop
  }

  // Videos that move, by the folder they're in now. Each folder's plan says whether it moves as a whole.
  const movingByDir = new Map<string, ApplyItem[]>()
  for (const i of items) {
    if (!i.move) continue
    const dir = parentDir(i.path) ?? ''
    movingByDir.set(dir, [...(movingByDir.get(dir) ?? []), i])
  }
  // The map is rebuilt every render; this key changes only when what moves changes.
  const movesKey = JSON.stringify([...movingByDir].map(([dir, group]) => [dir, group.map((i) => [i.path, i.move])]))
  const [plans, setPlans] = useState<Record<string, FolderMovePlan>>({})
  useEffect(() => {
    let isLive = true
    for (const [dir, group] of movingByDir) {
      void window.api
        .folderMovePreview({ dir, items: group.map((i) => ({ path: i.path, move: i.move! })) })
        .then((plan) => isLive && setPlans((p) => ({ ...p, [dir]: plan })))
    }
    return () => {
      isLive = false
    }
  }, [movesKey])
  /** Where one video ends up. */
  const moveCell = (item: ApplyItem): string => {
    const plan = plans[parentDir(item.path) ?? '']
    if (plan?.error) return "Can't move"
    const to = plan?.isWholeFolder ? plan.to : plan?.groups?.find((g) => g.paths.includes(item.path))?.to
    return to ? movePlaces({ from: parentDir(item.path) ?? '', to, isTv: item.move?.kind === 'tv' }).to : '…'
  }
  /** The folder a video ends up in, for the theme music and backdrops that go with it. */
  const whereIs = (path: string): string => {
    for (const [dir, plan] of Object.entries(plans)) {
      if (plan.error || !movingByDir.has(dir)) continue
      if (plan.isWholeFolder && plan.to && isInFolder(path, dir)) return plan.to + path.slice(dir.length)
      const to = !plan.isWholeFolder && plan.groups?.find((g) => g.paths.includes(path))?.to
      if (to) return joinPath(to, baseName(path))
    }
    return path
  }
  const extraSteps: ExtraStep[] = extras.map(({ dir, level, videos, picks }) => {
    const home = extrasHome({ dir, level, videos, whereIs })
    return { dir: home, was: plans[dir]?.isWholeFolder && plans[dir].to === home ? dir : undefined, picks }
  })
  const nfoChanges = useNfoChanges(items, filter === 'nfo')

  // Names that clash or are shared, looked for in the whole series on disk, opened here or not.
  const checkItems = items.map((item) => ({ item, target: targets.get(item.path) }))
  const checkKey = JSON.stringify(checkItems.map(({ item, target }) => [item.path, item.newName, item.move, target]))
  const [names, setNames] = useState<{ key: string; check?: NameCheck }>()
  useEffect(() => {
    if (!checkItems.length) return
    let isLive = true
    window.api.checkNames(checkItems).then(
      (check) => isLive && setNames({ key: checkKey, check }),
      () => isLive && setNames({ key: checkKey }),
    )
    return () => {
      isLive = false
    }
    // checkKey stands in for checkItems.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkKey])
  const isChecking = items.length > 0 && names?.key !== checkKey
  const check = isChecking ? undefined : names?.check
  const shared = check?.shared ?? []
  const taken = check?.taken ?? {}
  const takenCount = Object.keys(taken).length

  /** Why a file isn't changed: another video has its new name, or gets it first. */
  const skipReason = (item: ApplyItem): string => {
    const name = `"${item.newName ?? baseName(item.path)}"`
    return items.some((i) => i.path === taken[item.path]) ? `${baseName(taken[item.path])} gets the name ${name} first` : `${name} is already there`
  }

  /** The Moved list: a row for each folder that moves as a whole, and for each video that moves by itself. */
  const moveRows: MoveRow[] = [...movingByDir].flatMap(([dir, group]) => {
    const plan = plans[dir]
    if (plan?.isWholeFolder && plan.to) return [{ key: dir, name: baseName(dir), detail: `Whole folder, ${plural(group.length, 'video')}`, ...folderMovePlaces(dir, plan.to) }]
    return group.map((item) => {
      const row = { key: item.path, name: baseName(item.path), from: baseName(dir) }
      if (taken[item.path]) return { ...row, to: <span className="text-warn">Skipped: {skipReason(item)}</span> }
      if (plan?.error) return { ...row, to: <span className="text-bad">Can't move: {plan.error}</span> }
      const to = plan?.groups?.find((g) => g.paths.includes(item.path))?.to
      return { ...row, ...(to ? movePlaces({ from: dir, to, isTv: item.move?.kind === 'tv' }) : { to: '…' }) }
    })
  })

  const hasAnything = items.length > 0 || extras.length > 0
  /** What every tab's table shares: its files, and the ones that are skipped. */
  const common = {
    items: items.filter(FILTERS.find((f) => f.id === filter)?.has ?? (() => false)),
    // A folder that moves as a whole takes the skipped file along, so that part still happens.
    skippedOf: (item: ApplyItem) => (taken[item.path] ? `Skipped: ${skipReason(item)}.${item.move && plans[parentDir(item.path) ?? '']?.isWholeFolder ? ' It still moves with its folder.' : ''}` : undefined),
  }

  return (
    <Dialog
      title="Review changes"
      onClose={onCancel}
      isTable
      footer={
        <>
          {unchanged > 0 && (
            <span className="small muted">
              {plural(unchanged, 'checked file')} {unchanged === 1 ? 'has' : 'have'} nothing to change
            </span>
          )}
          <span className="spacer" />
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          {hasAnything && (
            <button className="btn primary" onClick={onConfirm} autoFocus>
              {!items.length ? 'Apply' : items.length > takenCount ? `Apply to ${plural(items.length - takenCount, 'file')}` : 'Apply'}
            </button>
          )}
        </>
      }
    >
      {!hasAnything && <p className="muted">Nothing to apply: the checked files already match.</p>}
      {extraSteps.length > 0 && <ExtrasTable steps={extraSteps} />}
      {takenCount > 0 && (
        <div className="note">
          {plural(takenCount, 'file')} won't be changed, because another video has {takenCount === 1 ? 'its' : 'their'} new name. {takenCount === 1 ? "It's" : "They're"} marked below.
        </div>
      )}
      {shared.length > 0 && (
        <div className="note part-note">
          <span>
            {plural(shared.length, 'name')} in this series {shared.length === 1 ? 'is' : 'are'} used by more than one video, such as an .mp4 and an .m4v. This covers every season on disk, not only the files you checked.
          </span>
          {filter !== 'names' && (
            <button className="btn small" onClick={() => showTab('names')}>
              Show {shared.length === 1 ? 'it' : 'them'}
            </button>
          )}
        </div>
      )}
      {isChecking && <p className="small muted">Looking through the series for videos with the same name…</p>}
      {!isChecking && items.length > 0 && !check && <p className="small text-warn">The series couldn't be checked for videos with the same name.</p>}
      {!!check?.unread.length && <p className="small text-warn">Not checked for videos with the same name, because it can't be read: {check.unread.join(', ')}</p>}
      {partsWithoutNfo > 0 && (
        <div className="note part-note">
          <span>
            {plural(partsWithoutNfo, 'multi-part episode file')} won't get an .nfo, so Jellyfin will still show TMDB's "(1)" in {partsWithoutNfo === 1 ? 'its title' : 'their titles'}.
          </span>
          <button className="btn small" onClick={onNfoForParts}>
            Write .nfo for {partsWithoutNfo === 1 ? 'it' : 'these'}
          </button>
        </div>
      )}
      {spotConflicts > 0 && (
        <div className="note part-note">
          <span>
            {plural(spotConflicts, 'special')} {spotConflicts === 1 ? 'has' : 'have'} two spots in the .nfo, after one season and before another. Only one can be right. To choose the "before" spot, cancel and open the file.
          </span>
          <button className="btn small" onClick={onKeepFirstSpots}>
            Keep the "after" spot{spotConflicts === 1 ? '' : 's'}
          </button>
        </div>
      )}
      {items.length > 0 && (
        <div className="review" ref={review}>
          <nav className="review-nav" aria-label="Show files by change">
            {FILTERS.map((f) => {
              const count = items.filter(f.has).length
              return (
                <button key={f.id} type="button" className={filter === f.id ? 'on' : ''} aria-pressed={filter === f.id} disabled={!count} onClick={() => showTab(f.id)}>
                  {f.label} <span>{count}</span>
                </button>
              )
            })}
            {shared.length > 0 && (
              <button type="button" className={filter === 'names' ? 'on' : ''} aria-pressed={filter === 'names'} onClick={() => showTab('names')}>
                Same name <span>{shared.length}</span>
              </button>
            )}
          </nav>
          {filter === 'all' && (
            <ReviewTable
              key="all"
              {...common}
              columns={[
                { label: 'File', width: '46%' },
                { label: 'Details', width: '14%' },
                { label: '.nfo', width: '12%' },
                { label: 'Folder', width: '28%' },
              ]}
              folderNote={(dir) => (movingByDir.has(dir) && (plans[dir]?.isWholeFolder || movingByDir.get(dir)!.length > 1) ? folderLine(dir, plans[dir], movingByDir.get(dir)!.length) : undefined)}
              underName={(item) => isRenamed(item) && <div className="text-ok">{item.newName}</div>}
              cellsOf={(item) => {
                const fields = fieldChanges(item)
                return [
                  [
                    fields.length ? <span title={fields.map((f) => f.label).join(', ')}>{plural(fields.length, 'field')}</span> : NO_CHANGE,
                    item.nfo ? nfoAction(item) : NO_CHANGE,
                    item.move ? <span className={plans[parentDir(item.path) ?? '']?.error ? 'text-bad' : 'text-ok'}>{moveCell(item)}</span> : NO_CHANGE,
                  ],
                ]
              }}
            />
          )}
          {filter === 'renamed' && (
            <ReviewTable
              key="renamed"
              {...common}
              columns={[
                { label: 'Current name', width: '50%' },
                { label: 'New name', width: '50%' },
              ]}
              cellsOf={(item) => [[<span className="text-ok">{item.newName}</span>]]}
            />
          )}
          {filter === 'details' && (
            <ReviewTable
              key="details"
              {...common}
              columns={[
                { label: 'File', width: '32%' },
                { label: 'Field', width: '16%' },
                { label: 'Now', width: '22%' },
                { label: 'New', width: '30%' },
              ]}
              cellsOf={(item) =>
                fieldChanges(item).map(({ id, label, value }) => {
                  const now = current.get(item.path)?.[id]?.trim()
                  return [
                    label,
                    now ? <LongText text={now} /> : <span className="muted">Empty</span>,
                    value.trim() ? <LongText text={value.trim()} isNew /> : <span className="text-warn">Cleared</span>,
                  ]
                })
              }
            />
          )}
          {filter === 'nfo' && (
            <ReviewTable
              key="nfo"
              {...common}
              columns={[
                { label: 'File', width: '58%' },
                { label: '.nfo', width: '16%' },
                { label: 'Lines', width: '26%' },
              ]}
              cellsOf={(item) => [[nfoAction(item), <NfoLines change={nfoChanges.get(item.path)} />]]}
            />
          )}
          {filter === 'moved' && <MoveTable rows={moveRows} />}
          {filter === 'names' && (
            <table className="fields compare review-table">
              <thead>
                <tr>
                  <th style={{ width: '42%' }}>File</th>
                  <th style={{ width: '22%' }}>Folder</th>
                  <th>What it means</th>
                </tr>
              </thead>
              {shared.map((s) => (
                <tbody key={s.kind + s.paths.join('|')}>
                  {s.paths.map((path, i) => (
                    <tr key={path}>
                      <td>
                        {baseName(path)}
                        {!targets.has(path) && <div className="muted small">Not being changed</div>}
                      </td>
                      <td>{baseName(parentDir(path) ?? '')}</td>
                      {i === 0 && <td rowSpan={s.paths.length}>{sharedLine(s)}</td>}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          )}
        </div>
      )}
    </Dialog>
  )
}

export default ConfirmDialog
