import type { Defaults } from '@shared/defaults'
import { defaultsPreview } from '@shared/defaultsPreview'

/** The example show at the top of Defaults, before and after. What a choice adds is highlighted. */
const DefaultsPreview = ({ value }: { value: Defaults }) => (
  <div className="defaults-preview">
    {defaultsPreview(value).map(({ title, lines }) => (
      <div key={title} role="group" aria-label={title}>
        <div className="setting-detail">{title}</div>
        {lines.map(({ depth, text, added }, i) => (
          <div key={i} className="preview-line" style={{ paddingLeft: depth ? `${depth * 2}ch` : 0 }}>
            {depth > 0 && <span className="preview-branch">└ </span>}
            {text}
            {added && <mark>{added}</mark>}
          </div>
        ))}
      </div>
    ))}
  </div>
)

export default DefaultsPreview
