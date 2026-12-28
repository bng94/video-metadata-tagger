import { useEffect, useRef, useState } from 'react'
import { mediaUrl } from '@shared/extras'
import ViewButton from './ViewButton'

interface MediaPlayerProps {
  path: string
  isVideo: boolean
  /** Changing it pauses or carries on. */
  isPaused: boolean
  onPaused: (isPaused: boolean) => void
}

/** 62 -> "1:02" */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** Plays a song or video from disk, starting right away. */
const MediaPlayer = ({ path, isVideo, isPaused, onPaused }: MediaPlayerProps) => {
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(0)
  const [hasFailed, setHasFailed] = useState(false)

  // Set here rather than in the markup, so closing it lets go of the file: it can't be in use when changes are applied.
  useEffect(() => {
    const el = media.current
    if (!el) return
    el.src = mediaUrl(path)
    return () => {
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
  }, [path])

  useEffect(() => {
    const el = media.current
    if (!el || hasFailed) return
    // A pause while it's still loading ends play() with an error that means nothing.
    if (isPaused) el.pause()
    else void el.play().catch(() => undefined)
  }, [isPaused, hasFailed])

  if (hasFailed)
    return (
      <div className="media-player">
        <span className="text-warn">This file can't be played here. Jellyfin may still play it.</span>
        <ViewButton path={path} kind="file" />
      </div>
    )
  const events = {
    onPlay: () => onPaused(false),
    onPause: () => onPaused(true),
    onError: () => setHasFailed(true),
  }
  if (isVideo) return <video ref={media} className="media-video" controls {...events} />
  return (
    <div className="media-player">
      <audio
        ref={media}
        onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
        onDurationChange={(e) => setLength(e.currentTarget.duration)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        {...events}
      />
      <input
        type="range"
        aria-label="Position"
        aria-valuetext={clock(time)}
        min={0}
        max={Number.isFinite(length) ? length : 0}
        step={0.1}
        value={time}
        onChange={(e) => {
          if (media.current) media.current.currentTime = Number(e.target.value)
        }}
      />
      <span className="muted small">
        {clock(time)}
        {Number.isFinite(length) && length > 0 ? ` / ${clock(length)}` : ''}
      </span>
    </div>
  )
}

export default MediaPlayer
