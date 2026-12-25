import { useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

/** Tables longer than this can be folded away. Shorter ones don't need it. */
const FOLD_OVER = 5

interface PreviewTableProps {
  /** The header cells. */
  head: ReactNode
  /** One <tr> per change. */
  rows: ReactNode[]
  /** What's in it, next to the fold arrow, e.g. "13 files". Without it the table can't be folded. */
  summary?: string
  /** Rows shown before "Show all". Every row when missing. */
  limit?: number
  /** Remembers under this name that the table is folded, for the next folder and the next start. */
  foldKey?: string
  className?: string
}

/** A table in the same style as a file's Details. A long one folds, from a bar that stays in view while scrolling. */
const PreviewTable = ({ head, rows, summary, limit = Infinity, foldKey, className = '' }: PreviewTableProps) => {
  const box = useRef<HTMLDivElement>(null)
  const storageKey = foldKey && `folded.${foldKey}`
  const [isFolded, setIsFolded] = useState(() => !!storageKey && localStorage.getItem(storageKey) === 'true')
  const [isShowingAll, setIsShowingAll] = useState(false)
  const canFold = !!summary && rows.length > FOLD_OVER
  const isHidden = canFold && isFolded
  const hasMore = rows.length > limit

  /** Makes the change, then brings the table's top back into view: it's above the screen when scrolled far into it. */
  const keepInView = (change: () => void) => {
    flushSync(change)
    box.current?.scrollIntoView({ block: 'nearest' })
  }
  const toggleFold = () => {
    if (storageKey) localStorage.setItem(storageKey, String(!isFolded))
    keepInView(() => setIsFolded(!isFolded))
  }
  const showAllButton = (
    <button className="link-btn" onClick={() => (isShowingAll ? keepInView(() => setIsShowingAll(false)) : setIsShowingAll(true))}>
      {isShowingAll ? 'Show fewer' : `Show all ${rows.length}`}
    </button>
  )

  return (
    <div ref={box}>
      {canFold && (
        <div className="fold-bar">
          <button className="fold-toggle" aria-expanded={!isFolded} onClick={toggleFold}>
            <span aria-hidden="true">{isFolded ? '▸' : '▾'}</span> {summary}
          </button>
          {!isHidden && hasMore && showAllButton}
        </div>
      )}
      {!isHidden && (
        <table className={`fields ${className}`}>
          <thead>
            <tr>{head}</tr>
          </thead>
          <tbody>{isShowingAll ? rows : rows.slice(0, limit)}</tbody>
        </table>
      )}
    </div>
  )
}

export default PreviewTable
