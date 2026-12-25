import { existsSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import type { SavedMatch } from '@/types'
import { dataPath } from '@main/config'

/**
 * Saved matches: "files named Power Rangers Mystic Force are Power Rangers (TMDB 2328), season 14".
 * Kept in the app's data folder like locks, so they survive rescans, restarts and reinstalls.
 * Used when a file is looked up without a match picked by hand.
 */
interface MappingFile {
  app: 'video-metadata-tagger'
  version: 1
  mappings: SavedMatch[]
}

const file = () => dataPath('mappings')

/** The name as read from filenames, compared without case or extra spaces. */
const key = (title: string) => title.trim().replace(/\s+/g, ' ').toLowerCase()

let cache: SavedMatch[] | undefined

/** Runs changes one after another: they all save through the same temporary file. */
let last: Promise<unknown> = Promise.resolve()
const inTurn = <T>(change: () => Promise<T>): Promise<T> => {
  const next = last.then(change)
  last = next.catch(() => undefined)
  return next
}

const load = async (): Promise<SavedMatch[]> => {
  if (cache) return cache
  try {
    const data = existsSync(file()) ? (JSON.parse(await readFile(file(), 'utf8')) as Partial<MappingFile>) : undefined
    cache = Array.isArray(data?.mappings)
      ? data.mappings.filter((m): m is SavedMatch => typeof m?.title === 'string' && typeof m.id === 'number' && (m.type === 'tv' || m.type === 'movie'))
      : []
  } catch {
    // A damaged file shouldn't stop the app; it's replaced on the next save.
    cache = []
  }
  return cache
}

const save = async (mappings: SavedMatch[]): Promise<void> => {
  cache = mappings
  const tmp = file() + '.tmp'
  await writeFile(tmp, JSON.stringify({ app: 'video-metadata-tagger', version: 1, mappings } satisfies MappingFile, null, 2))
  await rename(tmp, file())
}

export const listMappings = async () => [...(await load())].sort((a, b) => a.title.localeCompare(b.title))

/** Saves or replaces the match for files named `title`. */
export const saveMapping = (m: Omit<SavedMatch, 'savedAt'>): Promise<void> =>
  inTurn(async () => {
    const rest = (await load()).filter((x) => key(x.title) !== key(m.title))
    await save([...rest, { ...m, title: m.title.trim(), savedAt: new Date().toISOString() }])
  })

export const removeMapping = (title: string): Promise<void> =>
  inTurn(async () => save((await load()).filter((x) => key(x.title) !== key(title))))

/** The saved match for a parsed show or movie name. It works as a lookup override. */
export const mappingFor = async (title: string): Promise<SavedMatch | undefined> => {
  if (!title.trim()) return undefined
  return (await load()).find((x) => key(x.title) === key(title))
}
