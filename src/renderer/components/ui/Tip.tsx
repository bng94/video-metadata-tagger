interface TipProps {
  text: string
  /** Blue instead of yellow: it's fine to leave it as it is. */
  isOptional?: boolean
  /** What the button on the right says. */
  action?: string
  onAction: () => void
}

/** A suggestion under a setting, on its own coloured line. */
const Tip = ({ text, isOptional, action = 'Dismiss', onAction }: TipProps) => (
  <div className={isOptional ? 'tip optional' : 'tip'} role="note">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={isOptional ? 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM8 7.3v3.6M8 5v.1' : 'M8 2 14.5 13.5H1.5ZM8 6.5v3M8 11.6v.1'} />
    </svg>
    <span>{text}</span>
    <button type="button" onClick={onAction}>
      {action}
    </button>
  </div>
)

export default Tip
