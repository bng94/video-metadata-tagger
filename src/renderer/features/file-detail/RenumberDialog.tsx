// Gives an episode another number, in or out of Specials (season 0). The new number usually isn't the one TMDB matched,
// so this says what TMDB has at both numbers, and what changes, before anything does.

import { useEffect, useState, type FormEvent } from 'react'
import type { Match, MediaFile } from '@/types'
import Dialog from '@components/ui/Dialog'
import { episodeCode } from '@utils/edits'

export interface EpisodeNumber {
  season: string
  episode: string
}

interface RenumberDialogProps {
  file: MediaFile
  match?: Match
  /** The number it has now. */
  start: EpisodeNumber
  onCancel: () => void
  onConfirm: (to: EpisodeNumber) => void
}

/** What TMDB has at the typed number. */
type Found = { status: 'loading' | 'missing' | 'failed' } | { status: 'found'; title: string }

const RenumberDialog = ({ file, match, start, onCancel, onConfirm }: RenumberDialogProps) => {
  const [season, setSeason] = useState(start.season)
  const [episode, setEpisode] = useState(start.episode)
  const [found, setFound] = useState<Found>()

  const matched = match?.type === 'tv' && match.values.season && match.values.episode ? { season: match.values.season, episode: match.values.episode } : undefined
  const isComplete = !!season && Number(episode) > 0
  const isMismatch = !!matched && isComplete && (Number(matched.season) !== Number(season) || Number(matched.episode) !== Number(episode))
  const code = isComplete ? episodeCode(season, episode) : undefined
  const showId = matched ? match?.id : undefined

  useEffect(() => {
    if (!isMismatch || !showId) return setFound(undefined)
    let isLive = true
    setFound({ status: 'loading' })
    const t = setTimeout(() => {
      window.api
        .lookup(file, { type: 'tv', id: showId, season: Number(season), episode: Number(episode) })
        // IDs only come back when TMDB has the episode.
        .then((m) => isLive && setFound(m.ids ? { status: 'found', title: m.values.title ?? '' } : { status: 'missing' }))
        .catch(() => isLive && setFound({ status: 'failed' }))
    }, 350)
    return () => {
      isLive = false
      clearTimeout(t)
    }
  }, [file, showId, season, episode, isMismatch])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (isComplete) onConfirm({ season: String(Number(season)), episode: String(Number(episode)) })
  }
  const digits = (v: string) => v.replace(/\D/g, '')

  return (
    <Dialog
      title="Change number"
      subtitle={file.name}
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" form="renumber-form" className="btn primary" disabled={!isComplete}>
            {isMismatch ? `Use ${code} anyway` : code ? `Use ${code}` : 'Use this number'}
          </button>
        </>
      }
    >
      <form id="renumber-form" onSubmit={submit}>
        <p className="muted">Which season and episode is it? Season 0 is for specials.</p>
        <div className="placement-row">
          <label htmlFor="renumber-season">Season</label>
          <input id="renumber-season" className="num tiny" inputMode="numeric" value={season} onChange={(e) => setSeason(digits(e.target.value))} autoFocus />
          <label htmlFor="renumber-episode">Episode</label>
          <input id="renumber-episode" className="num tiny" inputMode="numeric" value={episode} onChange={(e) => setEpisode(digits(e.target.value))} />
        </div>
        {isMismatch && matched && (
          <div className="renumber-warning" role="alert">
            <strong>This doesn't match TMDB</strong>
            <dl>
              <dt>This video</dt>
              <dd>
                {episodeCode(matched.season, matched.episode)} · {match?.values.title}
              </dd>
              <dt>{code}</dt>
              <dd>
                {found?.status === 'found' && found.title}
                {found?.status === 'missing' && 'Not on TMDB'}
                {found?.status === 'failed' && "Couldn't check TMDB"}
                {found?.status === 'loading' && 'Checking…'}
              </dd>
            </dl>
            <p>
              {found?.status === 'found' && `Jellyfin and Kodi may show this video as "${found.title}". `}
              The .nfo will leave out the IDs and air date, since they belong to {episodeCode(matched.season, matched.episode)}. The filename doesn't change.
            </p>
          </div>
        )}
      </form>
    </Dialog>
  )
}

export default RenumberDialog
