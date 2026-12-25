import type { ReactNode } from 'react'

interface SettingRowProps {
  name: string
  /** Next to the name, e.g. "same as its folder". */
  note?: string
  /** What the setting does now, in plain words. Wraps when it's long. */
  detail?: ReactNode
  /** On the right: a button or a segmented control. Drops below the text when there's no room. */
  control?: ReactNode
  /** Under the row, at full width. */
  children?: ReactNode
}

/** One setting, laid out as in Settings: its name and what it does on the left, its control on the right. */
const SettingRow = ({ name, note, detail, control, children }: SettingRowProps) => (
  <section className="panel-row" aria-label={name}>
    <div className="setting-row">
      <div>
        <div className="setting-name">
          {name}
          {note && <span className="setting-note"> · {note}</span>}
        </div>
        {detail && <div className="setting-detail">{detail}</div>}
      </div>
      {control}
    </div>
    {children}
  </section>
)

export default SettingRow
