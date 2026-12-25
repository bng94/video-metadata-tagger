// A row of buttons where exactly one is picked: a choice between a few options, shown all at once.

export interface ModeOption<T extends string> {
  id: T
  label: string
  isDisabled?: boolean
  /** Shown on hover, e.g. why a choice is disabled. */
  title?: string
}

interface SegmentedProps<T extends string> {
  label: string
  options: ModeOption<T>[]
  value: T
  /** Called on every click, the picked choice too, so a choice like "Choose folder…" can open again. */
  onChange: (id: T) => void
}

/** The buttons alone, for a row inside a section. */
const Segmented = <T extends string>({ label, options, value, onChange }: SegmentedProps<T>) => (
  <div className="segmented" role="radiogroup" aria-label={label}>
    {options.map((o) => (
      <button
        key={o.id}
        type="button"
        role="radio"
        aria-checked={value === o.id}
        className={value === o.id ? 'on' : ''}
        disabled={o.isDisabled}
        title={o.title}
        onClick={() => onChange(o.id)}
      >
        {o.label}
      </button>
    ))}
  </div>
)

export default Segmented
