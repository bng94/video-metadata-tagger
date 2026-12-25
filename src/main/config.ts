// Settings for the main process in one place: environment variables, where the app keeps its
// data, and the window size. Nothing else reads process.env.

import { app } from 'electron'
import { join } from 'node:path'

/** Set by electron-vite in dev mode: the window loads this URL so changes show without a rebuild. */
export const DEV_SERVER_URL = process.env.ELECTRON_RENDERER_URL

/** Files the app keeps in its data folder (%APPDATA%\Video Metadata Tagger on Windows), never next to videos. */
export const DATA_FILES = {
  token: 'token.bin',
  tmdbCache: 'tmdb-cache.json',
  locks: 'locks.json',
  mappings: 'mappings.json',
  history: 'history.log',
}

/** Full path of one of the DATA_FILES. Called when needed, because the data folder is only known once Electron is ready. */
export const dataPath = (name: keyof typeof DATA_FILES) => join(app.getPath('userData'), DATA_FILES[name])

export const WINDOW_SIZE = { width: 1280, height: 860, minWidth: 960, minHeight: 600 }

export const TMDB_API_URL = 'https://api.themoviedb.org/3'
