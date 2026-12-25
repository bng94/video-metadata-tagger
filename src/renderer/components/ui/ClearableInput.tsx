import { useRef, type InputHTMLAttributes, type KeyboardEvent, type RefObject, type TextareaHTMLAttributes } from 'react'

/** A text box (or, with `rows`, a multi-line one) that shows an × to empty it while it has text. Used for every text box in the app. */
interface ClearableInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string
  /** Gets the typed text, and '' when the × is clicked. */
  onChange: (value: string) => void
  /** Makes it a textarea with this many rows. */
  rows?: number
  /** One value that wraps onto more lines when it's long, instead of running out of sight. Enter adds no line. */
  isWrapping?: boolean
  /** Classes for the wrapper that sizes it: "grow" in a row, "inline" for a narrow box. */
  wrapClassName?: string
  /** For a caller that needs the input itself, e.g. to insert text at the cursor. */
  inputRef?: RefObject<HTMLInputElement | null>
}

const ClearIcon = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
)

const ClearableInput = ({ value, onChange, rows, isWrapping, wrapClassName, inputRef, ...inputProps }: ClearableInputProps) => {
  const ownRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  const ref = (inputRef ?? ownRef) as RefObject<HTMLInputElement & HTMLTextAreaElement>
  const canClear = value !== '' && !inputProps.disabled && !inputProps.readOnly
  const clear = () => {
    onChange('')
    ref.current?.focus()
  }
  const wrapClass = ['clearable', rows || isWrapping ? 'multiline' : '', isWrapping ? 'wrapping' : '', canClear ? 'has-value' : '', wrapClassName ?? ''].filter(Boolean).join(' ')
  return (
    <span className={wrapClass}>
      {rows || isWrapping ? (
        <textarea
          {...(inputProps as unknown as TextareaHTMLAttributes<HTMLTextAreaElement>)}
          ref={ref}
          rows={rows ?? 1}
          value={value}
          onChange={(e) => onChange(isWrapping ? e.target.value.replace(/\s*\r?\n\s*/g, ' ') : e.target.value)}
          onKeyDown={isWrapping ? (e: KeyboardEvent) => e.key === 'Enter' && e.preventDefault() : undefined}
        />
      ) : (
        <input ref={ref} {...inputProps} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
      {canClear && (
        <button type="button" className="clear-btn" tabIndex={-1} aria-label="Clear" title="Clear" onMouseDown={(e) => e.preventDefault()} onClick={clear}>
          <ClearIcon />
        </button>
      )}
    </span>
  )
}

export default ClearableInput
