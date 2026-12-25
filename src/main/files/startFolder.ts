// Where the Choose folder and Choose files pickers open.

import { existsSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * Where a picker should open: the folder itself, or the folder a file is in. A folder that was moved,
 * renamed or is on a drive that's gone falls back to the nearest folder above it that's still there.
 */
export const startFolder = (path: string | undefined): string | undefined => {
  let dir = path
  try {
    if (dir && existsSync(dir) && !statSync(dir).isDirectory()) dir = dirname(dir)
  } catch {
    // An unreadable path is treated like a missing one.
  }
  while (dir && !existsSync(dir)) {
    const up = dirname(dir)
    if (up === dir) return undefined
    dir = up
  }
  return dir
}
