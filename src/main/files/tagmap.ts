// Tag names used for each field, per container. Verified against what Windows
// Explorer's Details tab displays (see fields.ts for which fields each format gets).

import type { Container, FieldId } from '@shared/fields'

type KeyMap = Partial<Record<FieldId, string[]>>

/** ffmpeg "-metadata" keys to write. The first key is also read back. */
export const WRITE_KEYS: Record<Container, KeyMap> = {
  mp4: {
    title: ['title'],
    comment: ['comment', 'description'],
    artists: ['artist'],
    year: ['date'],
    genre: ['genre'],
    show: ['show'],
    season: ['season_number'],
    episode: ['episode_sort'],
  },
  mkv: {
    title: ['title'],
    subtitle: ['SUBTITLE'],
    comment: ['COMMENT'],
    year: ['DATE_RELEASED'],
    genre: ['GENRE'],
    directors: ['DIRECTOR'],
    producers: ['PRODUCER'],
    writers: ['WRITTEN_BY'],
    publisher: ['PUBLISHER'],
    rating: ['LAW_RATING'],
    episode: ['PART_NUMBER'],
  },
  wmv: {
    title: ['title'],
    subtitle: ['WM/SubTitle'],
    year: ['WM/Year'],
    genre: ['WM/Genre'],
    directors: ['WM/Director'],
    producers: ['WM/Producer'],
    writers: ['WM/Writer'],
    publisher: ['publisher'],
    rating: ['WM/ParentalRating'],
    season: ['WM/SeasonNumber'],
    episode: ['WM/EpisodeNumber'],
  },
  avi: { title: ['title'], comment: ['comment'], artists: ['artist'], year: ['date'], genre: ['genre'] },
  mov: { title: ['title'], comment: ['comment'], artists: ['artist'], year: ['date'], genre: ['genre'] },
  none: {},
}

/** Keys to look for when showing a file's current value (ffprobe names vary a little). */
export const READ_KEYS: Record<Container, KeyMap> = {
  ...WRITE_KEYS,
  mkv: { ...WRITE_KEYS.mkv, comment: ['COMMENT', 'DESCRIPTION'], year: ['DATE_RELEASED', 'DATE'] },
  wmv: { ...WRITE_KEYS.wmv, genre: ['WM/Genre', 'genre'], year: ['WM/Year', 'date'], publisher: ['publisher', 'WM/Publisher'] },
  avi: { ...WRITE_KEYS.avi, year: ['date', 'creation_time'] },
}

/** MP4 fields Windows only reads from Microsoft's Xtra box. */
export const XTRA_KEYS: Partial<Record<FieldId, string>> = {
  subtitle: 'WM/SubTitle',
  directors: 'WM/Director',
  producers: 'WM/Producer',
  writers: 'WM/Writer',
  publisher: 'WM/Publisher',
  rating: 'WM/ParentalRating',
}
