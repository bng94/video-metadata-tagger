// The name of a theme song or backdrop: a selector with the names from Jellyfin's example, or one that's typed.

import { cleanName, THEME_PREFIX, type ExtraKind, type ExtraPick } from '@shared/extras'

type PickedName = Pick<ExtraPick, 'name' | 'custom'>

const CUSTOM = '/custom'
const CURRENT = '/current'

interface NamePickerProps {
  kind: ExtraKind
  /** The ready-made names. */
  names: string[]
  isTaken: (name: string) => boolean
  /** "S2Intro": the example in the empty box, and the name when it's left empty. */
  example: string
  /** Undefined for a file that keeps the name it has. */
  picked?: PickedName
  /** The name of a file that's already there. */
  current?: string
  /** With its dot. */
  extension: string
  /** Where the file ends up, or why it can't have the name. */
  note: string
  /** Undefined goes back to the current name. */
  onChange: (name: PickedName | undefined) => void
}

const NamePicker = ({ kind, names, isTaken, example, picked, current, extension, note, onChange }: NamePickerProps) => {
  const prefix = kind === 'theme' ? THEME_PREFIX : ''
  const type = (custom: string) => onChange({ custom, name: prefix + (cleanName(custom) || example) })
  const isCustom = picked?.custom !== undefined
  const options = picked?.name && !isCustom && !names.includes(picked.name) ? [picked.name, ...names] : names
  const choose = (value: string) => {
    if (value === CURRENT) onChange(undefined)
    else if (value === CUSTOM) type('')
    else onChange({ name: value })
  }
  return (
    <div className="name-picker">
      <select aria-label="Name" value={isCustom ? CUSTOM : (picked?.name ?? CURRENT)} onChange={(e) => choose(e.target.value)}>
        {current !== undefined && <option value={CURRENT}>{current} (current name)</option>}
        {options
          .filter((name) => name !== current)
          .map((name) => (
            <option key={name} value={name} disabled={name !== picked?.name && isTaken(name)}>
              {name}
              {name !== picked?.name && isTaken(name) ? ' (taken)' : ''}
            </option>
          ))}
        <option value={CUSTOM}>Custom…</option>
      </select>
      {isCustom && (
        <>
          {prefix && <span className="name-prefix">{prefix}</span>}
          <input type="text" aria-label="Custom name" value={picked.custom} placeholder={example} maxLength={100} spellCheck={false} autoFocus={!picked.custom} onChange={(e) => type(e.target.value)} />
        </>
      )}
      <span>{extension}</span>
      <span className="name-note">{note}</span>
    </div>
  )
}

export default NamePicker
