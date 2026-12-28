// Finds video files in a folder and reads their technical info and current tags.

import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, sep } from 'node:path'
import { ALL_FIELDS, containerFor, VIDEO_EXTENSIONS, type Container, type FieldId, type FieldValues } from '@shared/fields'
import { folderSkipper, isExtraVideo } from '@shared/leftAlone'
import { isDiscFolder, isListedFolder } from '@shared/library'
import { parseFileName } from '@shared/parser'
import { nfoPlacementOf, nfoSpotConflictOf, nfoTitleOf } from '@shared/nfo'
import type { FileInfo, MediaFile, NfoState } from '@/types'
import { FFPROBE, run } from '@main/files/binaries'
import { readXtra } from '@main/files/mp4xtra'
import { READ_KEYS, XTRA_KEYS } from '@main/files/tagmap'

const MAX_DEPTH = 6

const findVideos = async (folder: string, isRecursive: boolean, depth = 0): Promise<string[]> => {
  const out: string[] = []
  let entries
  try {
    entries = await readdir(folder, { withFileTypes: true })
  } catch (err) {
    // The chosen folder itself has to open. A subfolder that can't is skipped.
    if (depth === 0) throw new Error(`${folder} can't be opened. Check that it's still there and that its drive is connected.`, { cause: err })
    return out
  }
  const isLeftOut = folderSkipper(folder, entries.map((e) => e.name))
  for (const e of entries) {
    if (e.name.startsWith('.')) continue
    const full = join(folder, e.name)
    if (e.isDirectory()) {
      if (isRecursive && depth < MAX_DEPTH && !isLeftOut(e.name)) out.push(...(await findVideos(full, isRecursive, depth + 1)))
    } else if (e.isFile() && VIDEO_EXTENSIONS.includes(extname(e.name).toLowerCase()) && !isExtraVideo(e.name)) out.push(full)
  }
  return out
}

/** The folders directly in a series' folder. Only reads their names: nothing in them is opened. */
export const subfoldersOf = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true })
  return entries.filter((e) => e.isDirectory() && isListedFolder(e.name)).map((e) => join(dir, e.name))
}

const formatDuration = (seconds: number): string => {
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return [h, m, s % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

const formatSize = (bytes: number): string => {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

const frameRate = (rate?: string): string | undefined => {
  if (!rate) return undefined
  const [a, b] = rate.split('/').map(Number)
  if (!a || !b) return undefined
  return `${(a / b).toFixed(2).replace(/\.00$/, '')} fps`
}

interface Probe {
  format?: { duration?: string; tags?: Record<string, string> }
  streams?: { codec_type?: string; width?: number; height?: number; avg_frame_rate?: string; r_frame_rate?: string; channels?: number; sample_rate?: string; bit_rate?: string; disposition?: { attached_pic?: number } }[]
}

export const probe = async (file: string): Promise<Probe> => {
  const { stdout } = await run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file])
  return JSON.parse(stdout) as Probe
}

const lookupTag = (tags: Record<string, string>, keys: string[]): string | undefined => {
  const lower = Object.fromEntries(Object.entries(tags).map(([k, v]) => [k.toLowerCase(), v]))
  for (const k of keys) {
    const v = lower[k.toLowerCase()]
    if (v !== undefined && v !== '') return v
  }
  return undefined
}

const currentValues = (container: Container, tags: Record<string, string>, file: string): FieldValues => {
  const values: FieldValues = {}
  const xtra = container === 'mp4' ? readXtra(file) : {}
  for (const id of ALL_FIELDS) {
    const xtraKey = container === 'mp4' ? XTRA_KEYS[id] : undefined
    if (xtraKey) {
      if (xtra[xtraKey]?.length) values[id] = xtra[xtraKey].join('; ')
      continue
    }
    const keys = READ_KEYS[container]?.[id as FieldId]
    const v = keys ? lookupTag(tags, keys) : undefined
    if (v !== undefined) values[id] = id === 'year' ? v.slice(0, 4) : v
  }
  return values
}

/** What's in "<video name>.nfo", if it's there: the title, and a special's spot. */
export const nfoNextTo = async (videoPath: string): Promise<NfoState> => {
  try {
    const text = await readFile(join(dirname(videoPath), basename(videoPath, extname(videoPath)) + '.nfo'), 'utf8')
    return { hasNfo: true, nfoTitle: nfoTitleOf(text), nfoPlacement: nfoPlacementOf(text), nfoSpotConflict: nfoSpotConflictOf(text) }
  } catch {
    return {}
  }
}

export const readMediaFile = async (path: string): Promise<MediaFile> => {
  const ext = extname(path)
  const name = basename(path)
  const container = containerFor(ext)
  const st = await stat(path)
  const info: FileInfo = { size: formatSize(st.size), created: st.birthtime.toLocaleString() }
  let current: FieldValues = {}
  try {
    const p = await probe(path)
    const video = p.streams?.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
    const audio = p.streams?.find((s) => s.codec_type === 'audio')
    if (p.format?.duration) info.duration = formatDuration(Number(p.format.duration))
    if (video?.width) info.resolution = `${video.width} × ${video.height}`
    info.frameRate = frameRate(video?.avg_frame_rate) ?? frameRate(video?.r_frame_rate)
    if (audio) {
      const parts = [audio.channels === 2 ? 'Stereo' : audio.channels === 1 ? 'Mono' : audio.channels ? `${audio.channels} ch` : '']
      if (audio.sample_rate) parts.push(`${(Number(audio.sample_rate) / 1000).toFixed(1)} kHz`)
      if (audio.bit_rate) parts.push(`${Math.round(Number(audio.bit_rate) / 1000)} kbps`)
      info.audio = parts.filter(Boolean).join(', ')
    }
    current = currentValues(container, p.format?.tags ?? {}, path)
  } catch {
    // ffprobe couldn't read it; still list the file so it can be renamed.
  }

  // Folder names nearest-first help with names like "Season 2/E03.mp4".
  // The drive letter and the name of a network computer are never a show's name.
  const folders = dirname(path).replace(/^\\\\[^\\]+\\|^[A-Za-z]:\\?/, '').split(sep).reverse().slice(0, 3)
  return { path, name, ext, container, info, current, parsed: parseFileName(name, folders), ...(await nfoNextTo(path)) }
}

export const scanFolder = async (folder: string, isRecursive: boolean): Promise<MediaFile[]> => {
  return readFiles(await findVideos(folder, isRecursive))
}

/** Whether a video is part of a copied Blu-ray or DVD, also when that folder itself was opened. */
const isOnDisc = (path: string) => dirname(path).split(/[\\/]/).some(isDiscFolder)

/** Reads the given video files, in natural order (E2 before E10). */
export const readFiles = async (list: string[]): Promise<MediaFile[]> => {
  const paths = list
    .filter((p) => VIDEO_EXTENSIONS.includes(extname(p).toLowerCase()) && !isOnDisc(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const results: MediaFile[] = []
  // Probe a few files at a time so big folders don't spawn hundreds of processes.
  for (let i = 0; i < paths.length; i += 6) {
    // A file that's gone by the time it's read is left out, rather than stopping the whole scan.
    const read = await Promise.all(paths.slice(i, i + 6).map((p) => readMediaFile(p).catch(() => undefined)))
    results.push(...read.filter((f) => f !== undefined))
  }
  return results
}
