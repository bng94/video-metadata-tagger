// Field definitions and which fields each container format can hold.
//
// The support table comes from writing test files with ffmpeg and reading them
// back through Windows Explorer's Details tab. A field is only offered for a
// format when Windows (or, for MOV, macOS and media players) actually reads it.

export type FieldId =
  | 'title'
  | 'subtitle'
  | 'comment'
  | 'artists'
  | 'year'
  | 'genre'
  | 'directors'
  | 'producers'
  | 'writers'
  | 'publisher'
  | 'rating'
  | 'show'
  | 'season'
  | 'episode'

export type FieldValues = Partial<Record<FieldId, string>>

export type Container = 'mp4' | 'mkv' | 'avi' | 'wmv' | 'mov' | 'none'

/** Grouped the same way as the Windows Details tab. */
export const FIELD_GROUPS: { name: string; fields: { id: FieldId; label: string }[] }[] = [
  {
    name: 'Description',
    fields: [
      { id: 'title', label: 'Title' },
      { id: 'subtitle', label: 'Subtitle' },
      { id: 'comment', label: 'Comments' },
    ],
  },
  {
    name: 'Media',
    fields: [
      { id: 'artists', label: 'Contributing artists' },
      { id: 'year', label: 'Year' },
      { id: 'genre', label: 'Genre' },
    ],
  },
  {
    name: 'Origin',
    fields: [
      { id: 'directors', label: 'Directors' },
      { id: 'producers', label: 'Producers' },
      { id: 'writers', label: 'Writers' },
      { id: 'publisher', label: 'Publisher' },
    ],
  },
  {
    name: 'Content',
    fields: [{ id: 'rating', label: 'Parental rating' }],
  },
  {
    name: 'Episode',
    fields: [
      { id: 'show', label: 'Show name' },
      { id: 'season', label: 'Season number' },
      { id: 'episode', label: 'Episode number' },
    ],
  },
]

export const ALL_FIELDS: FieldId[] = FIELD_GROUPS.flatMap((g) => g.fields.map((f) => f.id))

/** Fields holding several names; edited as "A; B; C". */
export const LIST_FIELDS: FieldId[] = ['artists', 'genre', 'directors', 'producers', 'writers']

const SUPPORT: Record<Container, FieldId[]> = {
  mp4: ALL_FIELDS,
  mkv: ['title', 'subtitle', 'comment', 'year', 'genre', 'directors', 'producers', 'writers', 'publisher', 'rating', 'episode'],
  wmv: ['title', 'subtitle', 'year', 'genre', 'directors', 'producers', 'writers', 'publisher', 'rating', 'season', 'episode'],
  avi: ['title', 'comment', 'artists', 'year', 'genre'],
  mov: ['title', 'comment', 'artists', 'year', 'genre'],
  none: [],
}

export const supports = (container: Container, field: FieldId): boolean => {
  return SUPPORT[container].includes(field)
}

const CONTAINERS: Record<string, Container> = {
  '.mp4': 'mp4',
  '.m4v': 'mp4',
  '.mkv': 'mkv',
  '.webm': 'mkv',
  '.avi': 'avi',
  '.wmv': 'wmv',
  '.asf': 'wmv',
  '.mov': 'mov',
}

/** Every extension the scanner picks up. Ones not in CONTAINERS are rename-only. */
export const VIDEO_EXTENSIONS = [
  ...Object.keys(CONTAINERS),
  '.mpg',
  '.mpeg',
  '.m2ts',
  '.mts',
  '.ts',
  '.vob',
  '.flv',
  '.3gp',
  '.ogv',
  '.divx',
  '.rmvb',
]

export const containerFor = (ext: string): Container => {
  return CONTAINERS[ext.toLowerCase()] ?? 'none'
}

export const CONTAINER_NOTES: Record<Container, string> = {
  mp4: '',
  mkv: 'MKV and WebM files can hold most fields. Windows shows Year as "Date released".',
  wmv: '',
  avi: 'AVI files only hold a few basic fields.',
  mov: "MOV tags are written, but Windows Explorer doesn't display them. macOS and media players do.",
  none: "This format can't hold metadata. The file will only be renamed.",
}
