import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { parseIdQuery, parseTitleQuery, type IdQuery, type TitleQuery } from '@shared/idquery'
import type { Candidate, MatchOverride, MediaFile, MediaKind } from '@/types'
import ClearableInput from '@components/ui/ClearableInput'
import Dialog from '@components/ui/Dialog'
import Segmented from '@components/ui/Segmented'
import { errorText } from '@utils/errorText'

interface MatchDialogProps {
  file: MediaFile
  sameShow: MediaFile[]
  /** Opened from a folder's panel: sameShow is every file in the folder. */
  isWholeFolder?: boolean
  onClose: () => void
  onPick: (targets: MediaFile[], override: MatchOverride) => void
}

const pad = (n: number) => String(n).padStart(2, '0')

/** What a pasted ID or link points at, e.g. "TMDB show 57243 · S00E44". */
const describeId = (id: IdQuery): string => {
  if (id.kind === 'imdb') return `IMDb ${id.id}`
  if (id.kind === 'tvdb') return `TVDB ${id.id}`
  const what = id.type === 'tv' ? 'show' : id.type === 'movie' ? 'movie' : 'ID'
  const where = id.season === undefined ? '' : id.episode !== undefined ? ` · S${pad(id.season)}E${pad(id.episode)}` : ` · season ${id.season}`
  return `TMDB ${what} ${id.id}${where}`
}

/** What was read from a typed title, e.g. "Doctor Who · 2005 · S00E44"; undefined when it's just a title. */
const describeTitle = (q: TitleQuery): string | undefined => {
  if (q.year === undefined && q.season === undefined && q.episode === undefined && !q.episodeTitle) return undefined
  const where =
    q.season !== undefined && q.episode !== undefined
      ? `S${pad(q.season)}E${pad(q.episode)}`
      : q.season === 0
        ? 'Specials'
        : q.season !== undefined
          ? `Season ${q.season}`
          : q.episode !== undefined
            ? `Episode ${q.episode}`
            : undefined
  return [q.title, q.year, where, q.episodeTitle && `“${q.episodeTitle}”`].filter((p) => p !== undefined && p !== '').join(' · ')
}

const SearchIcon = () => (
  <svg className="search-icon" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
)

const MatchDialog = ({ file, sameShow, isWholeFolder: wholeFolder, onClose, onPick }: MatchDialogProps) => {
  const [type, setType] = useState<MediaKind>(file.parsed.kind === 'movie' ? 'movie' : 'tv')
  const [query, setQuery] = useState(file.parsed.title)
  const [year, setYear] = useState(file.parsed.year?.toString() ?? '')
  const [season, setSeason] = useState(file.parsed.season?.toString() ?? '')
  const [episode, setEpisode] = useState(file.parsed.episode?.toString() ?? '')
  const [results, setResults] = useState<Candidate[]>()
  const [matchedBy, setMatchedBy] = useState<string>()
  const [note, setNote] = useState<string>()
  const [error, setError] = useState<string>()
  const [isForAllFiles, setIsForAllFiles] = useState(!!wholeFolder && sameShow.length > 1)
  /** With "use for all": puts every file in this TMDB season. Empty keeps each file's own season. */
  const [allSeason, setAllSeason] = useState('')
  /** With "use for all": save the pick in the app's settings so a rescan finds it again. */
  const [shouldRemember, setShouldRemember] = useState(true)

  /** A match is saved by the name read from the filename, so a file without one has nothing to save it under. */
  const hasTitle = !!file.parsed.title.trim()

  const idQuery = parseIdQuery(query)
  const isId = !!idQuery
  const titleQuery = isId ? undefined : parseTitleQuery(query)
  /** A year typed in the search box wins over the Year box. */
  const hasTypedYear = titleQuery?.year !== undefined
  const chip = idQuery ? describeId(idQuery) : titleQuery && describeTitle(titleQuery)
  /** Bumped by each search, so a slow earlier one can't overwrite newer results. */
  const searchId = useRef(0)

  const run = async (text = query) => {
    const id = ++searchId.current
    setError(undefined)
    setMatchedBy(undefined)
    setNote(undefined)
    if (!text.trim()) {
      setResults([])
      return
    }
    setResults(undefined)
    const isTextId = !!parseIdQuery(text)
    try {
      const res = await window.api.search({ query: text.trim(), type, year: !isTextId && year ? Number(year) : undefined, hintYear: file.parsed.year })
      if (id !== searchId.current) return
      setResults(res.results)
      setMatchedBy(res.matchedBy)
      setNote(res.note)
    } catch (err) {
      if (id !== searchId.current) return
      setError(errorText(err))
      setResults([])
    }
  }

  /** Esc empties the search box (and the results) while it has text. */
  const clearOnEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !query) return
    e.preventDefault()
    changeQuery('')
  }

  const changeQuery = (v: string) => {
    setQuery(v)
    setError(undefined)
    // Emptied: clear the results too. A pasted ID or link searches straight away.
    if (!v.trim() || parseIdQuery(v)) void run(v)
  }

  useEffect(() => {
    void run()
    // Search when the dialog opens, and again when the type changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type])

  const pick = (c: Candidate) => {
    const override: MatchOverride = { type: c.type, id: c.id }
    // A result pinned to one episode (from an IMDb or TMDB episode link) only applies to this file.
    if (c.season !== undefined && c.episode !== undefined) {
      onPick([file], { ...override, season: c.season, episode: c.episode })
      return
    }
    const isForAll = c.type === 'tv' && isForAllFiles && sameShow.length > 1
    // A link to a season puts the files in it; otherwise the season typed below, if any.
    const pickedSeason = c.season !== undefined ? String(c.season) : allSeason
    if (isForAll && pickedSeason) override.season = Number(pickedSeason)
    if (isForAll && shouldRemember && hasTitle) {
      void window.api.saveMapping({
        title: file.parsed.title,
        type: c.type,
        id: c.id,
        name: `${c.name}${c.year ? ` (${c.year})` : ''}`,
        season: pickedSeason ? Number(pickedSeason) : undefined,
      })
    }
    if (c.type === 'tv' && !isForAll) {
      if (c.season !== undefined) override.season = c.season
      else if (season) override.season = Number(season)
      if (episode) override.episode = Number(episode)
    }
    onPick(isForAll ? sameShow : [file], override)
  }

  return (
    <Dialog
      title="Change match"
      subtitle={file.name}
      onClose={onClose}
      isWide
      footer={
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
      }
    >
      <Segmented
        label="Type"
        value={type}
        onChange={setType}
        options={[
          { id: 'tv', label: 'TV show' },
          { id: 'movie', label: 'Movie' },
        ]}
      />

      <form
        className="searchrow"
        onSubmit={(e) => {
          e.preventDefault()
          void run()
        }}
      >
        <span className="search-field grow">
          <SearchIcon />
          <ClearableInput
            wrapClassName="grow"
            value={query}
            onChange={changeQuery}
            onKeyDown={clearOnEscape}
            placeholder="Title, or an IMDb or TMDB link"
            aria-label="Title, or an IMDb or TMDB link or ID"
            autoFocus
          />
        </span>
        <ClearableInput
          className="num"
          wrapClassName="inline"
          value={isId || hasTypedYear ? '' : year}
          disabled={isId || hasTypedYear}
          onChange={(v) => setYear(v.replace(/\D/g, '').slice(0, 4))}
          placeholder="Year"
          title={isId ? 'Not needed for a link or ID' : hasTypedYear ? 'Taken from the search' : type === 'tv' ? 'The year the show first aired' : 'The release year'}
          aria-label={type === 'tv' ? 'First aired year' : 'Release year'}
        />
        <button className="btn primary" type="submit">
          Search
        </button>
      </form>
      {chip ? (
        <p className="small hint">
          <span className="id-chip">{chip}</span>
        </p>
      ) : (
        <p className="muted small hint">
          To find an episode, add S01E05, <em>special</em>, <em>season 2</em> or <em>episode</em> and its title. Or paste an IMDb or TMDB link.
        </p>
      )}
      {error && <p className="text-bad small">{error}</p>}

      {type === 'movie' && wholeFolder && sameShow.length > 1 && <p className="small muted">A movie is one file, so it only goes to {file.name}. For another file, open it and use its own Change match.</p>}
      {type === 'tv' && (
        <div className="episode-row">
          {sameShow.length > 1 && (
            <label className="check small">
              <input type="checkbox" checked={isForAllFiles} onChange={(e) => setIsForAllFiles(e.target.checked)} />
              {wholeFolder
                ? `Use the show I pick for all ${sameShow.length} files in this folder (each keeps its own episode number)`
                : `Use the show I pick for all ${sameShow.length} files named "${file.parsed.title}" (each keeps its own episode number)`}
            </label>
          )}
          {isForAllFiles && sameShow.length > 1 && (
            <span className="small se-inputs">
              <label htmlFor="all-season">Put them all in season</label>
              <ClearableInput
                id="all-season"
                className="num tiny"
                wrapClassName="inline"
                value={allSeason}
                placeholder="own"
                onChange={(v) => setAllSeason(v.replace(/\D/g, ''))}
              />
              <span className="muted">
                {allSeason
                  ? `S01E05 becomes S${allSeason.padStart(2, '0')}E05 on TMDB. Use it when a show's seasons are numbered differently there.`
                  : "Empty: each file keeps its own season."}
              </span>
            </span>
          )}
          {isForAllFiles && sameShow.length > 1 && hasTitle && (
            <label className="check small">
              <input type="checkbox" checked={shouldRemember} onChange={(e) => setShouldRemember(e.target.checked)} />
              Remember this for files named "{file.parsed.title}"
            </label>
          )}
          {!(isForAllFiles && sameShow.length > 1) && (
            <span className="small se-inputs">
              Season
              <ClearableInput className="num tiny" wrapClassName="inline" value={season} onChange={(v) => setSeason(v.replace(/\D/g, ''))} aria-label="Season" />
              Episode
              <ClearableInput className="num tiny" wrapClassName="inline" value={episode} onChange={(v) => setEpisode(v.replace(/\D/g, ''))} aria-label="Episode" />
            </span>
          )}
        </div>
      )}

      {note && <p className="small muted results-note">{note}</p>}
      <ul className="results">
        {results === undefined && <li className="muted">Searching…</li>}
        {results?.length === 0 && !error && (
          <li className="muted">
            {!query.trim()
              ? 'Type a title, or paste a link.'
              : matchedBy
                ? `TMDB has nothing for ${matchedBy.replace(/^TMDB /, '')}.`
                : 'No results. Try a shorter or English title, or remove the year.'}
          </li>
        )}
        {results?.map((c) => (
          <li key={`${c.type}-${c.id}-${c.season ?? ''}-${c.episode ?? ''}`} className="result-row">
            <button className="result" onClick={() => pick(c)}>
              {c.poster ? <img src={c.poster} alt="" className="poster" /> : <span className="poster none" aria-hidden="true" />}
              <span className="result-text">
                <strong>
                  {c.name}
                  {c.year ? ` (${c.year})` : ''}
                  {c.type !== type && <span className="pill">{c.type === 'tv' ? 'TV show' : 'Movie'}</span>}
                </strong>
                {c.originalName && <span className="small">Original title: {c.originalName}</span>}
                {c.season !== undefined && (
                  <span className="small text-ok">
                    {c.episode !== undefined ? `S${pad(c.season)}E${pad(c.episode)}` : `Season ${c.season}`}
                    {c.episodeName ? ` · ${c.episodeName}` : ''}
                    {c.episode !== undefined && <span className="muted"> · for this file only</span>}
                  </span>
                )}
                <span className="muted overview">{c.overview || 'No description on TMDB.'}</span>
              </span>
            </button>
            <a
              className="small tmdb-link"
              href={c.url}
              onClick={(e) => {
                e.preventDefault()
                void window.api.openExternal(c.url)
              }}
            >
              View on TMDB
            </a>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}

export default MatchDialog
