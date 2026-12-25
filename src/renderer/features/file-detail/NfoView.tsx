// The .nfo, line by line. With one already next to the video it opens on what changes, laid out
// like a GitHub diff; the current file and the new version are one click away.

import { useMemo, useState } from 'react'
import type { NfoPreview } from '@/types'
import { diffLines, type DiffLine } from '@shared/lineDiff'
import Segmented from '@components/ui/Segmented'

interface NfoViewProps {
  preview: NfoPreview
  /** The switch is on, so applying writes this. */
  isOn: boolean
  /** It isn't known yet whether this is a movie or an episode, so there's no new version. */
  isKindUnknown: boolean
}

type View = 'changes' | 'current' | 'new'

/** Unchanged lines shown around each change. */
const CONTEXT = 3
const SIGN: Record<DiffLine['kind'], string> = { same: '', removed: '-', added: '+' }

/** A line with its tags coloured and its changed part marked. Rendered as text, never as HTML. */
const LineText = ({ text, mark }: { text: string; mark?: [number, number] }) => {
  let at = 0
  return text.split(/(<[^>]+>)/).map((part, i) => {
    const start = at
    at += part.length
    const className = part.startsWith('<') ? 'xml-tag' : undefined
    const from = Math.max(start, mark?.[0] ?? 0)
    const to = Math.min(at, mark?.[1] ?? 0)
    if (from >= to) {
      return (
        <span key={i} className={className}>
          {part}
        </span>
      )
    }
    return (
      <span key={i} className={className}>
        {part.slice(0, from - start)}
        <mark>{part.slice(from - start, to - start)}</mark>
        {part.slice(to - start)}
      </span>
    )
  })
}

type Block = { lines: DiffLine[]; isHidden: boolean }

/** Groups lines into shown runs and long unchanged runs that start folded. */
const blocksOf = (lines: DiffLine[]): Block[] => {
  const isNear = lines.map((_, i) => lines.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some((l) => l.kind !== 'same'))
  const blocks: Block[] = []
  lines.forEach((line, i) => {
    const last = blocks.at(-1)
    if (last && last.isHidden === !isNear[i]) last.lines.push(line)
    else blocks.push({ lines: [line], isHidden: !isNear[i] })
  })
  // Folding one line saves nothing.
  return blocks.map((b) => (b.lines.length > 1 ? b : { ...b, isHidden: false }))
}

const NfoView = ({ preview, isOn, isKindUnknown }: NfoViewProps) => {
  const { current, xml, name, currentName } = preview
  const [picked, setPicked] = useState<View>('changes')
  const [opened, setOpened] = useState<Set<number>>(new Set())
  const diff = useMemo(() => (current !== undefined && xml ? diffLines(current, xml) : undefined), [current, xml])
  const added = diff?.filter((l) => l.kind === 'added').length ?? 0
  const removed = diff?.filter((l) => l.kind === 'removed').length ?? 0
  const isSame = !!diff && !added && !removed

  // Nothing to compare: the file as it is, or as it will be created.
  const view: View = !diff ? (xml ? 'new' : 'current') : isSame ? 'current' : picked
  const plainText = view === 'current' ? current : xml
  const plainLines = view === 'changes' || plainText === undefined ? [] : diffLines(plainText, plainText)

  const note =
    current === undefined
      ? isOn
        ? 'Will be created when you apply'
        : 'Not there yet. Turn on the switch to create it'
      : !xml
        ? isKindUnknown
          ? 'The file as it is now'
          : 'Never changed by the app'
        : isSame
          ? 'Already up to date, nothing changes'
          : isOn
            ? 'Will be updated when you apply'
            : 'Stays as it is until you turn on the switch'

  const row = (l: DiffLine) => (
    <tr key={`${l.kind}${l.oldNumber ?? ''}-${l.newNumber ?? ''}`} className={view === 'changes' ? l.kind : 'same'}>
      <td className="diff-num">{l.oldNumber}</td>
      {view === 'changes' && <td className="diff-num">{l.newNumber}</td>}
      {view === 'changes' && <td className="diff-sign">{SIGN[l.kind]}</td>}
      <td className="diff-text">
        <LineText text={l.text} mark={l.mark} />
      </td>
    </tr>
  )

  return (
    <section className="nfo-view">
      <div className="nfo-view-head">
        <div className="nfo-view-title">
          <span className="mono">{name}</span>
          {currentName && currentName !== name && <span className="muted small">Now called {currentName}</span>}
          <span className="muted small">{note}</span>
        </div>
        {diff && !isSame && (
          <>
            <span className="diff-count" aria-label={`${added} lines added, ${removed} lines removed`}>
              <span className="text-ok">+{added}</span> <span className="text-bad">-{removed}</span>
            </span>
            <Segmented
              label="Which version to show"
              value={view}
              onChange={setPicked}
              options={[
                { id: 'changes', label: 'Changes' },
                { id: 'current', label: 'Current' },
                { id: 'new', label: 'New' },
              ]}
            />
          </>
        )}
      </div>
      {preview.status === 'convert' && view === 'changes' && (
        <p className="muted small nfo-view-note">This is a {xml?.includes('<episodedetails') ? 'movie' : 'episode'} .nfo now. It becomes {xml?.includes('<episodedetails') ? 'an episode' : 'a movie'} one, and artwork is kept.</p>
      )}
      <div className="diff" tabIndex={0} aria-label=".nfo contents">
        <table>
          <tbody>
            {view === 'changes'
              ? blocksOf(diff!).map((b, i) =>
                  b.isHidden && !opened.has(b.lines[0].oldNumber!) ? (
                    <tr key={`fold${i}`} className="diff-fold">
                      <td colSpan={4}>
                        <button onClick={() => setOpened((s) => new Set(s).add(b.lines[0].oldNumber!))}>Show {b.lines.length} unchanged lines</button>
                      </td>
                    </tr>
                  ) : (
                    b.lines.map(row)
                  ),
                )
              : plainLines.map(row)}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default NfoView
