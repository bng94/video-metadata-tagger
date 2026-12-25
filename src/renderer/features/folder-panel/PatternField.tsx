import { useRef } from 'react'
import ClearableInput from '@components/ui/ClearableInput'

/** Where the last pattern used is kept. */
export const PATTERN_KEY = 'namePattern'

/** A pattern box with clickable tokens that insert at the cursor. Used for filenames and folder names. */
interface PatternFieldProps {
  value: string
  onChange: (value: string) => void
  /** Shown as buttons under the box; clicking one inserts it where the cursor is. */
  tokens: readonly string[]
  label: string
  placeholder?: string
}

const PatternField = (props: PatternFieldProps) => {
  const ref = useRef<HTMLInputElement>(null)
  const insert = (token: string) => {
    const el = ref.current
    const at = el?.selectionStart ?? props.value.length
    const end = el?.selectionEnd ?? at
    props.onChange(props.value.slice(0, at) + token + props.value.slice(end))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + token.length, at + token.length)
    })
  }
  return (
    <>
      <ClearableInput isWrapping inputRef={ref} className="pattern-input" value={props.value} onChange={props.onChange} placeholder={props.placeholder} spellCheck={false} aria-label={props.label} />
      <div className="fp-tokens" aria-label={`Insert into ${props.label.toLowerCase()}`}>
        {props.tokens.map((t) => (
          <button key={t} type="button" className="token" onClick={() => insert(t)}>
            {t}
          </button>
        ))}
      </div>
    </>
  )
}

export default PatternField
