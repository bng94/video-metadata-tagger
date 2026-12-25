import type { ReactNode } from 'react'

/** A label and what it names, lined up in a `.labeled` grid: "Current name" next to the name. */
const Labeled = ({ label, children }: { label: string; children: ReactNode }) => (
  <>
    <span className="labeled-name">{label}</span>
    <div className="labeled-value">{children}</div>
  </>
)

export default Labeled
