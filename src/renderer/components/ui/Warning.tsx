import type { ReactNode } from 'react'

type WarningIcon = 'warning' | 'error'

const ICONS: Record<WarningIcon, string> = {
  warning: 'M8 2 14.5 13.5H1.5ZM8 6.5v3M8 11.6v.1',
  error: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4',
}

interface WarningProps {
  title: string
  icon?: WarningIcon
  /** Red instead of yellow: there's nothing to apply until it's fixed. */
  isBad?: boolean
  children?: ReactNode
  /** Buttons that settle it, under the text. */
  actions?: ReactNode
  /** Adds an X that hides it until the next rescan. */
  onDismiss?: () => void
}

/** An outlined box that says what's off. It goes away once that's fixed. */
const Warning = ({ title, icon = 'warning', isBad, children, actions, onDismiss }: WarningProps) => (
  <section className={isBad ? 'warning bad' : 'warning'} aria-label={title}>
    <div className="warning-head">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      <strong>{title}</strong>
      {onDismiss && (
        <button type="button" className="warning-dismiss" aria-label="Dismiss" title="Hides this until the next rescan." onClick={onDismiss}>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <path d="M2 2l8 8M10 2l-8 8" />
          </svg>
        </button>
      )}
    </div>
    {children}
    {actions && <div className="warning-actions">{actions}</div>}
  </section>
)

export default Warning
