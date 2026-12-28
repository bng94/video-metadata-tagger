// Lets the window play a theme song or backdrop video, and show a picture, from disk, at vmt-media://file/<path>.
// Only audio, video and image files are served, a piece at a time so seeking works.

import { protocol } from 'electron'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { Readable } from 'node:stream'
import { AUDIO_EXTENSIONS, IMAGE_EXTENSIONS, MEDIA_SCHEME } from '@shared/extras'
import { VIDEO_EXTENSIONS } from '@shared/fields'

/** Types the player can't work out by itself. The rest are recognized by their contents. */
const TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

/** Has to run before the app is ready. */
export const registerMediaScheme = () => protocol.registerSchemesAsPrivileged([{ scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, stream: true } }])

export const serveMedia = () =>
  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const path = decodeURIComponent(new URL(request.url).pathname.slice(1))
      const ext = extname(path).toLowerCase()
      if (![...AUDIO_EXTENSIONS, ...VIDEO_EXTENSIONS, ...IMAGE_EXTENSIONS].includes(ext)) return new Response(undefined, { status: 403 })
      const info = await stat(path)
      if (!info.isFile()) return new Response(undefined, { status: 404 })
      const { size } = info
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '')
      const start = range ? Number(range[1]) : 0
      const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      if (start > end) return new Response(undefined, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
      const headers: Record<string, string> = { 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': String(end - start + 1), 'Content-Type': TYPES[ext] ?? 'application/octet-stream' }
      if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
      return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, { status: range ? 206 : 200, headers })
    } catch {
      return new Response(undefined, { status: 404 })
    }
  })
