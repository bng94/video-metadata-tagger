// The theme songs, theme videos and backdrop images of a folder: every file it has now, each with its
// own Play or View, and what's added when changes are applied. Songs play in their row; videos and images
// open in PreviewDialog, which also has their Rename, Replace and Remove. A season's panel only covers the
// season's own files, a series' panel only the series' own.

import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { EXTRA_KINDS, introName, isNameTaken, mediaUrl, placeKey, placeOf, planExtras, pickKey, readyNames, startingName, stemOf, type ExtraKind, type ExtraPick, type ExtrasLevel, type FoundExtras } from '@shared/extras'
import { baseName } from '@shared/library'
import MediaPlayer from '@components/ui/MediaPlayer'
import SettingRow from '@components/ui/SettingRow'
import DeleteExtraDialog from './DeleteExtraDialog'
import NamePicker from './NamePicker'
import PreviewDialog from './PreviewDialog'

export interface ExtrasPlace {
  dir: string
  /** Undefined when the folder can't have its own, e.g. a library with several movies loose in it. */
  level?: ExtrasLevel
  /** The season its videos are from, for names like "S2Intro". */
  season?: number
  /** What's in the folder now. Undefined while it's being read. */
  found?: FoundExtras
  /** The changes picked for this folder. */
  picks: ExtraPick[]
  onPicks: (picks: ExtraPick[]) => void
  /** Changes are being reviewed or applied, so nothing may be playing. */
  isBusy: boolean
}

const PLACE: Record<ExtrasLevel, string> = { series: 'the show', season: 'this season', movie: 'the movie', folder: 'this folder' }

interface Section {
  kind: ExtraKind
  name: string
  item: string
  use: string
}

const SECTIONS: Section[] = [
  { kind: 'theme', name: 'Theme songs', item: 'song', use: 'play while you browse' },
  { kind: 'backdrops', name: 'Theme videos', item: 'video', use: 'play behind' },
  { kind: 'images', name: 'Backdrop images', item: 'image', use: 'still pictures behind' },
]

const extensionOf = (path: string) => /\.[^.]+$/.exec(baseName(path))?.[0] ?? ''

const isSamePath = (a: string | undefined, b: string | undefined) => !!a && a.toLowerCase() === b?.toLowerCase()

const PlayIcon = ({ shape }: { shape: 'play' | 'pause' }) => (
  <svg width="12" height="12" viewBox="0 0 10 10" aria-hidden="true">
    {shape === 'play' && <path d="M2 0.8v8.4L9 5z" fill="currentColor" />}
    {shape === 'pause' && <path d="M1.8 1h2.4v8H1.8zM5.8 1h2.4v8H5.8z" fill="currentColor" />}
  </svg>
)

interface FileRowProps {
  kind: ExtraKind
  /** What's played or shown: the new file when it replaces one. */
  path: string
  /** Its song is playing, or paused halfway. */
  isOpen: boolean
  onOpen: () => void
  /** Its name, and what happens to it. */
  children: ReactNode
  actions: ReactNode
  /** Under the row, e.g. to pick its name. */
  below?: ReactNode
}

const FileRow = ({ kind, path, isOpen, onOpen, children, actions, below }: FileRowProps) => {
  const [isPaused, setIsPaused] = useState(false)
  const isSong = kind === 'theme'
  const press = () => {
    if (isOpen) return setIsPaused(!isPaused)
    setIsPaused(false)
    onOpen()
  }
  const verb = isOpen && !isPaused ? 'Pause' : 'Play'
  return (
    <li>
      <div className="extra-row">
        {isSong ? (
          <button className="btn small play-btn" aria-label={`${verb} ${baseName(path)}`} title={verb} onClick={press}>
            <PlayIcon shape={verb === 'Play' ? 'play' : 'pause'} />
          </button>
        ) : (
          <span className="extra-thumb">{kind === 'images' ? <img src={mediaUrl(path)} alt="" loading="lazy" /> : <PlayIcon shape="play" />}</span>
        )}
        <div className="extra-text">{children}</div>
        <div className="extra-actions">
          {actions}
          {!isSong && (
            <button className="btn small" aria-label={`${kind === 'images' ? 'View' : 'Play'} ${baseName(path)}`} onClick={onOpen}>
              {kind === 'images' ? 'View' : 'Play'}
            </button>
          )}
        </div>
      </div>
      {below}
      {isSong && isOpen && <MediaPlayer key={path} path={path} isVideo={false} isPaused={isPaused} onPaused={setIsPaused} />}
    </li>
  )
}

const ExtrasRows = ({ dir, level, season, found, picks, onPicks, isBusy }: ExtrasPlace) => {
  /** The one song that's playing, by path. */
  const [playing, setPlaying] = useState<string>()
  /** The image or video that's open in the preview, by the path its row has. */
  const [viewing, setViewing] = useState<string>()
  /** The file whose name is being picked, by path. */
  const [naming, setNaming] = useState<string>()
  const [asking, setAsking] = useState<ExtraPick & { removes: string }>()
  useEffect(() => {
    if (!isBusy) return
    setPlaying(undefined)
    setViewing(undefined)
  }, [isBusy])

  if (!level) return <SettingRow name="Themes and backdrops" detail="These belong to one show or movie. Move each one into its own folder first." />

  const intro = introName(dir, level === 'season' ? season : undefined)
  const has: FoundExtras = found ?? { theme: [], backdrops: [], images: [] }
  const plan = planExtras([{ dir, picks }], [has])
  const placeFor = (pick: ExtraPick) => plan.find((p) => pickKey(p) === pickKey(pick))?.to
  /** The names in use once changes are applied, leaving out one file's own. */
  const takenWith = (list: ExtraPick[], except?: ExtraPick) => {
    const kept = EXTRA_KINDS.flatMap((kind) => has[kind]).filter((path) => !list.some((p) => isSamePath(p.removes ?? p.renames, path)))
    const planned = planExtras([{ dir, picks: list }], [has]).filter((p) => p.to && !(except && pickKey(p) === pickKey(except)))
    return new Set([...kept.map(placeOf), ...planned.map((p) => p.to!)].map(placeKey))
  }

  const add = async (kind: ExtraKind) => {
    const all = [...picks]
    for (const path of await window.api.chooseExtras(kind)) {
      if (all.some((p) => isSamePath(p.path, path))) continue
      all.push({ kind, path, ...startingName({ kind, path, intro, taken: takenWith(all) }) })
    }
    if (all.length > picks.length) onPicks(all)
  }
  const replace = async (kind: ExtraKind, removes: string) => {
    const [path] = await window.api.chooseExtras(kind, true)
    if (path && !isSamePath(path, removes)) setAsking({ kind, path, removes, isPermanent: found?.isPermanent })
  }
  const undo = (pick: ExtraPick) => {
    setPlaying(undefined)
    setNaming(undefined)
    onPicks(picks.filter((p) => p !== pick))
  }

  const section = ({ kind, name, item, use }: Section) => {
    const files = has[kind]
    const changeOf = (path: string) => picks.find((p) => isSamePath(p.removes ?? p.renames, path))
    const added = picks.filter((p) => p.kind === kind && p.path && !p.removes)
    const countAfter = (k: ExtraKind) => has[k].filter((path) => !picks.some((p) => isSamePath(p.removes, path))).length + picks.filter((p) => p.kind === k && p.path).length
    const count = countAfter(kind)
    const isChanging = added.length > 0 || files.some(changeOf)
    const detail = !found ? (
      'Reading the folder…'
    ) : found.isUnreadable ? (
      <span className="text-warn">This folder can't be read right now.</span>
    ) : !count && !isChanging ? (
      `None. Optional, ${use} ${PLACE[level]} in Jellyfin.`
    ) : (
      [
        `${count ? `${count} ${item}${count === 1 ? '' : 's'}` : 'None'}${isChanging ? ' after you apply' : ''}.`,
        count > 1 && kind !== 'images' && 'Jellyfin shuffles them.',
        count > 0 && level === 'series' && 'Also for seasons without their own.',
        count > 0 && kind === 'theme' && countAfter('backdrops') > 0 && `${count === 1 ? "It won't" : "They won't"} play while there are theme videos, unless theme videos are off in Jellyfin.`,
        count > 0 && kind === 'backdrops' && countAfter('theme') > 0 && `${count === 1 ? 'Plays' : 'They play'} instead of the theme songs.`,
      ]
        .filter(Boolean)
        .join(' ')
    )
    const view = (path: string | undefined) => {
      setPlaying(undefined)
      setNaming(undefined)
      setViewing(path)
    }
    /** `row` is the file its row is about, which isn't what's shown when another one replaces it. */
    const player = (path: string, row = path) => ({ kind, path, isOpen: playing === path, onOpen: () => (kind === 'theme' ? setPlaying(path) : view(row)) })
    const undoButton = (pick: ExtraPick, what: string) => (
      <button className="btn small" aria-label={`Undo ${what}`} onClick={() => undo(pick)}>
        Undo
      </button>
    )
    /** The name selector of a file to add, or of one that's there, which only gets a change once another name is picked. */
    const namePicker = (path: string, pick?: ExtraPick) => {
      const taken = takenWith(picks, pick)
      // Its own name is only free for itself.
      if (!pick) taken.delete(placeKey(placeOf(path)))
      const isTaken = (n: string) => isNameTaken({ kind, name: n, taken })
      const to = pick && placeFor(pick)
      const isRenamedTo = to && placeKey(to).replace(/^.*\//, '') !== pick?.name?.toLowerCase()
      return (
        <NamePicker
          kind={kind}
          names={readyNames(kind, intro, isTaken)}
          isTaken={isTaken}
          example={intro}
          picked={pick}
          current={pick?.path ? undefined : stemOf(path)}
          extension={extensionOf(path)}
          note={to ? `${isRenamedTo ? 'That name is taken. ' : ''}Saved as ${to.replaceAll('/', '\\')}` : 'Pick another name, or keep this one.'}
          onChange={(picked) => {
            // A rename that's been picked keeps its selector open, to go on typing.
            if (kind !== 'theme' && !pick?.path) setNaming(path)
            const others = picks.filter((p) => p !== pick)
            if (pick?.path) onPicks(picks.map((p) => (p === pick ? { ...p, custom: undefined, ...picked } : p)))
            else onPicks(picked ? [...others, { kind, renames: path, ...picked }] : others)
          }}
        />
      )
    }

    const askToRemove = (path: string) => setAsking({ kind, removes: path, isPermanent: found?.isPermanent })
    const preview = () => {
      const rows = [...files, ...added.map((p) => p.path!)]
      const index = rows.findIndex((path) => path === viewing)
      // While something is asked about it, only the question is open.
      if (kind === 'theme' || index < 0 || asking) return undefined
      const path = rows[index]
      const change = files.includes(path) ? changeOf(path) : added.find((p) => p.path === path)
      const waiting = !change
        ? undefined
        : change.renames
          ? `Renamed to ${baseName(placeFor(change) ?? '')} when you apply.`
          : change.path && change.removes
            ? `Replaces ${baseName(path)} when you apply.`
            : change.path
              ? `Added as ${baseName(placeFor(change) ?? '')} when you apply.`
              : `${change.isPermanent ? 'Permanently deleted' : 'Removed'} when you apply.`
      return (
        <PreviewDialog
          kind={kind}
          path={change?.path ?? path}
          index={index}
          count={rows.length}
          onGoTo={(i) => view(rows[i])}
          waiting={waiting}
          onUndo={() => change && undo(change)}
          namePicker={(naming === path || change?.renames) && namePicker(path, change)}
          onRename={() => setNaming(naming === path ? undefined : path)}
          onReplace={() => void replace(kind, path)}
          onRemove={() => askToRemove(path)}
          onClose={() => view(undefined)}
        />
      )
    }

    return (
      <Fragment key={name}>
        <SettingRow
          name={name}
          detail={detail}
          control={
            <button className="btn small" aria-label={`Add ${name.toLowerCase()}`} disabled={!found || found.isUnreadable} onClick={() => void add(kind)}>
              Add…
            </button>
          }
        >
          {files.length + added.length > 0 && (
            <ul className="extra-list" aria-label={name}>
              {files.map((path) => {
                const file = baseName(path)
                const change = changeOf(path)
                if (change?.renames)
                  return (
                    <FileRow key={path} {...player(path)} actions={undoButton(change, `renaming ${file}`)} below={kind === 'theme' && namePicker(path, change)}>
                      <s>{file}</s> <span className="text-ok">{baseName(placeFor(change) ?? '')}</span> <span className="muted">renamed when you apply</span>
                    </FileRow>
                  )
                if (change)
                  return (
                    <FileRow key={path} {...player(change.path ?? path, path)} actions={undoButton(change, change.path ? `replacing ${file}` : `removing ${file}`)}>
                      <s>{file}</s> {change.path && <span className="text-ok">{baseName(change.path)}</span>}{' '}
                      <span className="muted">{change.path ? 'replaces it when you apply' : change.isPermanent ? 'deleted when you apply' : 'removed when you apply'}</span>
                    </FileRow>
                  )
                return (
                  <FileRow
                    key={path}
                    {...player(path)}
                    below={kind === 'theme' && naming === path && namePicker(path)}
                    actions={
                      kind === 'theme' && (
                        <>
                          <button className="btn small" aria-label={`Rename ${file}`} aria-expanded={naming === path} onClick={() => setNaming(naming === path ? undefined : path)}>
                            Rename
                          </button>
                          <button className="btn small" aria-label={`Replace ${file}`} onClick={() => void replace(kind, path)}>
                            Replace…
                          </button>
                          <button className="btn small" aria-label={`Remove ${file}`} onClick={() => askToRemove(path)}>
                            Remove
                          </button>
                        </>
                      )
                    }
                  >
                    {file}
                  </FileRow>
                )
              })}
              {added.map((pick) => (
                <FileRow key={pick.path} {...player(pick.path!)} actions={undoButton(pick, `adding ${baseName(pick.path!)}`)} below={namePicker(pick.path!, pick)}>
                  <span className="text-ok">+ {baseName(placeFor(pick) ?? '')}</span> <span className="muted">from {baseName(pick.path!)}</span>
                </FileRow>
              ))}
            </ul>
          )}
        </SettingRow>
        {preview()}
      </Fragment>
    )
  }

  return (
    <>
      {SECTIONS.map(section)}
      {asking && (
        <DeleteExtraDialog
          pick={asking}
          onCancel={() => setAsking(undefined)}
          onConfirm={() => {
            setPlaying(undefined)
            setNaming(undefined)
            onPicks([...picks, asking])
            setAsking(undefined)
          }}
        />
      )}
    </>
  )
}

export default ExtrasRows
