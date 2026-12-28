// The frame every dialog shares (Settings has its own, with sections): the title and the buttons
// stay in place, and only what's between them scrolls.

import { useEffect, useRef, type ReactNode } from 'react'

interface DialogProps {
  title: string
  /** Before the title, e.g. a spinner or a check mark. */
  icon?: ReactNode
  /** Under the title, e.g. the file it's about. Wraps when it's long. */
  subtitle?: string
  /** Closes it from the ×, Escape, or a click outside. Without it the dialog can't be dismissed. */
  onClose?: () => void
  isWide?: boolean
  /** Wider still, for a table with long filenames. */
  isTable?: boolean
  isBusy?: boolean
  footer?: ReactNode
  children?: ReactNode
}

const Dialog = ({ title, icon, subtitle, onClose, isWide, isTable, isBusy, footer, children }: DialogProps) => {
  const ref = useRef<HTMLDivElement>(null)
  // Keeps the keyboard in the dialog, not on the button behind it, when nothing inside takes the focus.
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus()
  }, [])
  // A button that's gone after it was clicked (Undo) takes the focus with it, and Escape would do nothing.
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) ref.current?.focus()
  })
  return (
    <div
      ref={ref}
      // A click on plain text focuses this instead of nothing, so Escape still works.
      tabIndex={-1}
      className={isBusy ? 'overlay blocking' : 'overlay'}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      aria-busy={isBusy}
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
      // A text box that used Escape to empty itself has already handled it.
      onKeyDown={(e) => e.key === 'Escape' && !e.defaultPrevented && onClose?.()}
    >
      <div className={isTable ? 'dialog framed table' : isWide ? 'dialog framed wide' : 'dialog framed'}>
        <header className="dialog-head">
          {icon}
          <div className="dialog-title">
            <h2>{title}</h2>
            {subtitle && <div className="mono muted">{subtitle}</div>}
          </div>
          {onClose && (
            <button type="button" className="settings-close" aria-label="Close" onClick={onClose}>
              ×
            </button>
          )}
        </header>
        <div className="dialog-body">{children}</div>
        {footer && <footer className="dialog-foot">{footer}</footer>}
      </div>
    </div>
  )
}

export default Dialog
