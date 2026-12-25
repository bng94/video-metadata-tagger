// The top of a folder's panel: what applying would do here, before opening Review.

interface ChangeSummaryProps {
  renamed: number
  /** Checked files that keep the name they have. */
  keeping: number
  moved: number
  /** Where they go, or why nothing moves. */
  movedTo: string
  tagged: number
  /** Which fields, and how many .nfo files. */
  taggedWith: string
  problems: number
}

const ChangeSummary = ({ renamed, keeping, moved, movedTo, tagged, taggedWith, problems }: ChangeSummaryProps) => (
  <div className="change-summary" role="group" aria-label="What applying changes in this folder">
    <div>
      <strong>{renamed} renamed</strong>
      <span>{!keeping ? 'Every checked file' : `${keeping} keep${keeping === 1 ? 's its' : ' their'} name`}</span>
    </div>
    <div>
      <strong>{moved} moved</strong>
      <span>{movedTo}</span>
    </div>
    <div>
      <strong>
        {tagged} get{tagged === 1 ? 's' : ''} details
      </strong>
      <span>{taggedWith}</span>
    </div>
    <div className={problems ? 'warn' : ''}>
      <strong>{problems} to review</strong>
      <span>{problems ? 'Listed below' : 'Nothing looks off'}</span>
    </div>
  </div>
)

export default ChangeSummary
