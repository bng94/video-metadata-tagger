// Paths to the bundled ffmpeg and ffprobe binaries.
// In a packaged app they are unpacked next to app.asar, so the path is adjusted.

import { execFile } from 'node:child_process'
import { sep } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import ffprobeStatic from 'ffprobe-static'

const unpacked = (p: string) => p.replace(`app.asar${sep}`, `app.asar.unpacked${sep}`)

export const FFMPEG = unpacked(ffmpegStatic)
export const FFPROBE = unpacked(ffprobeStatic.path)

/** Thrown when the user stops applying. The file it was working on is left as it was. */
export class CancelledError extends Error {
  constructor() {
    super('Stopped before this file was changed. It is as it was.')
  }
}

/** Runs a bundled tool. Aborting `signal` kills it. */
export const run = (bin: string, args: string[], signal?: AbortSignal): Promise<{ stdout: string; stderr: string }> => {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { maxBuffer: 32 * 1024 * 1024, windowsHide: true, signal }, (err, stdout, stderr) => {
      if (signal?.aborted) reject(new CancelledError())
      else if (err) reject(new Error(stderr.trim().split('\n').slice(-3).join(' ') || err.message))
      else resolve({ stdout, stderr })
    })
  })
}
