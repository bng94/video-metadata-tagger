import type { ReactNode } from 'react'
import ResultLinks, { type ResultLink } from './ResultLinks'

interface ResultRowProps {
  poster?: string
  /** Shows the whole picture: Wikipedia's may be a wide logo. */
  isWholePoster?: boolean
  title: ReactNode
  /** Lines between the title and the description. */
  children?: ReactNode
  overview: ReactNode
  /** Where the description comes from. Under it, so a long description can't cut it off. */
  credit?: string
  links: ResultLink[]
  /** Missing on a row that only informs. */
  onPick?: () => void
}

/** A title found for Change match: poster, name, description and links to its pages. */
const ResultRow = ({ poster, isWholePoster, title, children, overview, credit, links, onPick }: ResultRowProps) => {
  const content = (
    <>
      {poster ? <img src={poster} alt="" className={`poster${isWholePoster ? ' whole' : ''}`} /> : <span className="poster none" aria-hidden="true" />}
      <span className="result-text">
        <strong>{title}</strong>
        {children}
        <span className="muted overview">{overview}</span>
        {credit && <span className="muted small">{credit}</span>}
      </span>
    </>
  )
  return (
    <li className="result-row">
      {onPick ? (
        <button className="result" onClick={onPick}>
          {content}
        </button>
      ) : (
        <div className="result">{content}</div>
      )}
      <ResultLinks links={links} />
    </li>
  )
}

export default ResultRow
