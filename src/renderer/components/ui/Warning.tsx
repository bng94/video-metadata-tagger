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
}

/** An outlined box that says what's off. It has no buttons: it goes away once that's fixed. */
const Warning = ({ title, icon = 'warning', isBad, children }: WarningProps) => (
  <section className={isBad ? 'warning bad' : 'warning'} aria-label={title}>
    <div className="warning-head">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      <strong>{title}</strong>
    </div>
    {children}
  </section>
)

export default Warning
