import type { ReactNode } from 'react'
import PreviewTable from './PreviewTable'

export interface MoveRow {
  key: string
  /** The file, or the folder when it moves as a whole. */
  name: string
  /** Said under the name, e.g. how many videos a folder has. */
  detail?: string
  from: string
  to: ReactNode
  /** Whether it moves. Only used with onToggle. */
  isOn?: boolean
}

interface MoveTableProps {
  rows: MoveRow[]
  nameLabel?: string
  /** Next to the fold arrow, e.g. "3 files". Without it the table can't be folded. */
  summary?: string
  limit?: number
  foldKey?: string
  /** Adds a tick box to each row. */
  onToggle?: (key: string, isOn: boolean) => void
}

/** Which file goes where: its name, the folder it's in now and the folder it moves to. */
const MoveTable = ({ rows, nameLabel = 'File', summary, limit, foldKey, onToggle }: MoveTableProps) => (
  <PreviewTable
    className="compare"
    summary={summary}
    limit={limit}
    foldKey={foldKey}
    head={
      <>
        {onToggle && <th className="col-check" aria-label="Move" />}
        <th>{nameLabel}</th>
        <th className="col-place">Now in</th>
        <th className="col-place">Moves to</th>
      </>
    }
    rows={rows.map(({ key, name, detail, from, to, isOn }) => (
      <tr key={key} className={onToggle && !isOn ? 'off' : ''}>
        {onToggle && (
          <td className="col-check">
            <input type="checkbox" aria-label={`Move ${name}`} checked={!!isOn} onChange={(e) => onToggle(key, e.target.checked)} />
          </td>
        )}
        <td>
          {name}
          {detail && <div className="muted small">{detail}</div>}
        </td>
        <td className="col-from">{from}</td>
        <td>{to}</td>
      </tr>
    ))}
  />
)

export default MoveTable
