import { Fragment, useState, type ReactNode } from 'react'
import type { ApplyItem } from '@/types'
import { baseName, parentDir } from '@shared/library'

/** Files listed before "Show all". A whole series at once would be slow to draw. */
const LIMIT = 60

export interface Column {
  label: string
  /** Share of the table's width, e.g. "30%". */
  width: string
}

interface ReviewTableProps {
  columns: Column[]
  items: ApplyItem[]
  /** What happens to the folder itself, next to its name. */
  folderNote?: (dir: string) => ReactNode
  /** One file's cells, or several rows of them. The file's own cell is added in front. */
  cellsOf: (item: ApplyItem) => ReactNode[][]
  /** Under the filename. */
  underName?: (item: ApplyItem) => ReactNode
  /** Why a file isn't changed after all. It takes the place of its cells. */
  skippedOf: (item: ApplyItem) => string | undefined
}

/** The files a tab lists, under the folder they're in now. */
const ReviewTable = ({ columns, items, folderNote, cellsOf, underName, skippedOf }: ReviewTableProps) => {
  const [isShowingAll, setIsShowingAll] = useState(false)
  const shown = isShowingAll ? items : items.slice(0, LIMIT)
  const groups = new Map<string, ApplyItem[]>()
  for (const item of shown) {
    const dir = parentDir(item.path) ?? ''
    groups.set(dir, [...(groups.get(dir) ?? []), item])
  }
  const countIn = (dir: string) => items.filter((i) => (parentDir(i.path) ?? '') === dir).length

  const rowsOf = (item: ApplyItem) => {
    const skipped = skippedOf(item)
    const rows = skipped ? [] : cellsOf(item)
    return (
      <Fragment key={item.path}>
        {(rows.length ? rows : [[]]).map((cells, i) => (
          <tr key={i}>
            {i === 0 && (
              <td rowSpan={rows.length || 1}>
                <div className="review-file">
                  {baseName(item.path)}
                  {!skipped && underName?.(item)}
                </div>
              </td>
            )}
            {skipped ? (
              <td colSpan={columns.length - 1} className="text-warn">
                {skipped}
              </td>
            ) : (
              cells.map((cell, n) => <td key={n}>{cell}</td>)
            )}
          </tr>
        ))}
      </Fragment>
    )
  }

  return (
    <>
      <table className="fields compare review-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} style={{ width: c.width }}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        {[...groups].map(([dir, group]) => {
          const note = folderNote?.(dir)
          const n = countIn(dir)
          return (
            <tbody key={dir}>
              <tr className="review-folder">
                <td colSpan={columns.length} title={dir}>
                  {baseName(dir)}
                  <span>
                    {' '}
                    · {n} file{n === 1 ? '' : 's'}
                    {note && <> · {note}</>}
                  </span>
                </td>
              </tr>
              {group.map(rowsOf)}
            </tbody>
          )
        })}
      </table>
      {items.length > shown.length && (
        <button type="button" className="link-btn" onClick={() => setIsShowingAll(true)}>
          Show all {items.length} files
        </button>
      )}
    </>
  )
}

export default ReviewTable
