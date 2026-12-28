export interface ResultLink {
  label: string
  url: string
}

/** Links to a title's pages, opened in the browser. */
const ResultLinks = ({ links }: { links: ResultLink[] }) => (
  <span className="result-links small">
    {links.map(({ label, url }) => (
      <a
        key={url}
        href={url}
        onClick={(e) => {
          e.preventDefault()
          void window.api.openExternal(url)
        }}
      >
        {label}
      </a>
    ))}
  </span>
)

export default ResultLinks
