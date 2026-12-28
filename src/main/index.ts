import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync, statSync } from 'node:fs'
import { dirname, join, parse } from 'node:path'
import type { ApplyItem, ApplyResult, MatchOverride, MediaFile, FolderMoveRequest, NameCheckItem, NfoPreviewRequest, SavedMatch, SearchRequest } from '@/types'
import { lookup, search } from '@main/metadata/lookup'
import { VIDEO_EXTENSIONS } from '@shared/fields'
import { AUDIO_EXTENSIONS, IMAGE_EXTENSIONS, type ExtraKind, type ExtraStep } from '@shared/extras'
import { nfoNextTo, readFiles, scanFolder, subfoldersOf } from '@main/files/media'
import { clearToken, saveToken, tokenStatus } from '@main/storage/token'
import { testToken } from '@main/metadata/tmdb'
import { applyExtras, previewExtras, readExtras } from '@main/files/extras'
import { applyItem, previewNfo } from '@main/files/writer'
import { isDriveGone } from '@main/files/failure'
import { moveFolder, pathAfterFolderMove, planFolderMove, withMove } from '@main/files/folderMove'
import { checkNames } from '@main/files/nameCheck'
import { startFolder } from '@main/files/startFolder'
import { isSavedForOtherYear } from '@shared/pick'
import { listMappings, mappingFor, removeMapping, saveMapping } from '@main/storage/mappings'
import { exportLocks, importLocks, lockCount, lockStatus, setLocks } from '@main/storage/locks'
import { uninstall, uninstallInfo } from '@main/uninstall'
import { registerMediaScheme, serveMedia } from '@main/mediaProtocol'
import { DEV_SERVER_URL, WINDOW_SIZE } from '@main/config'

let win: BrowserWindow | undefined

const createWindow = (): void => {
  win = new BrowserWindow({
    ...WINDOW_SIZE,
    title: 'Video Metadata Tagger',
    backgroundColor: '#f6f6f4',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })

  // Links open in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // Reloading the app's own page is fine; going anywhere else isn't.
  win.webContents.on('will-navigate', (e) => {
    if (e.url !== win?.webContents.getURL()) e.preventDefault()
  })
  win.webContents.on('render-process-gone', (_e, { reason }) => {
    if (reason !== 'clean-exit') void offerReload(win!)
  })

  if (DEV_SERVER_URL) void win.loadURL(DEV_SERVER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

/** The window's own process crashed, so it can't show anything itself. Applying runs here and isn't affected. */
const offerReload = async (crashed: BrowserWindow): Promise<void> => {
  const { response } = await dialog.showMessageBox(crashed, {
    type: 'error',
    title: 'Video Metadata Tagger',
    message: 'Something went wrong',
    detail: applying
      ? 'The window stopped working, but your changes are still being applied. Reload it, then click Rescan in a moment to see them.'
      : "The window stopped working. Reload it to open your folder again. Choices you hadn't applied are lost.",
    buttons: ['Reload', 'Close the app'],
    defaultId: 0,
    cancelId: 0,
  })
  if (crashed.isDestroyed()) return
  if (response === 0) crashed.webContents.reload()
  else crashed.close()
}

ipcMain.handle('token:status', () => tokenStatus())
ipcMain.handle('token:save', async (_e, token: string) => {
  const clean = token.trim()
  if (!clean) return { isOk: false, error: 'Paste your token first.' }
  try {
    if (!(await testToken(clean))) return { isOk: false, error: 'TMDB rejected that token. Use the "API Read Access Token", not the shorter API key.' }
    await saveToken(clean)
    return { isOk: true }
  } catch (err) {
    return { isOk: false, error: err instanceof Error ? err.message : "Couldn't reach TMDB. Check your internet connection." }
  }
})
ipcMain.handle('token:clear', () => clearToken())

ipcMain.handle('folder:choose', async (_e, from?: string) => {
  const res = await dialog.showOpenDialog(win!, { properties: ['openDirectory'], defaultPath: startFolder(from) })
  return res.canceled ? undefined : res.filePaths[0]
})
ipcMain.handle('folder:scan', (_e, folder: string, isRecursive: boolean) => scanFolder(folder, isRecursive))
ipcMain.handle('folder:subfolders', (_e, dir: string) => subfoldersOf(dir))
ipcMain.handle('files:choose', async (_e, from?: string) => {
  const res = await dialog.showOpenDialog(win!, {
    properties: ['openFile', 'multiSelections'],
    defaultPath: startFolder(from),
    filters: [
      { name: 'Videos', extensions: VIDEO_EXTENSIONS.map((e) => e.slice(1)) },
      { name: 'All files', extensions: ['*'] },
    ],
  })
  return res.canceled ? [] : res.filePaths
})
ipcMain.handle('files:read', async (_e, paths: string[]) => {
  // Skip files that were moved or deleted since they were picked.
  const present = paths.filter((p) => existsSync(p))
  return readFiles(present)
})
ipcMain.handle('tmdb:lookup', async (_e, file: MediaFile, override?: MatchOverride) => {
  if (override) return lookup(file, override)
  // A match saved for this name wins over the folder's TMDB id and over searching TMDB again.
  // The filename's own title is checked too: in a show/season folder layout the show folder's name is
  // the main title, but the match may have been saved under the name in the file ("Power Rangers Mystic Force").
  const { title, altTitle } = file.parsed
  let savedTitle: string | undefined
  let saved: SavedMatch | undefined
  for (const name of [title, altTitle]) {
    saved = name ? await mappingFor(name) : undefined
    if (saved) {
      savedTitle = name
      break
    }
  }
  if (!saved) return lookup(file)
  // Saved for a show with this name from another year: the file's own year decides, when TMDB has a sure match for it.
  if (savedTitle && isSavedForOtherYear({ savedName: saved.name, title: savedTitle, year: file.parsed.year })) {
    const own = await lookup(file)
    if (own.confidence === 'high') return own
  }
  const m = await lookup(file, saved)
  const note = `Saved match for "${savedTitle}"${saved.season !== undefined ? `, season ${saved.season}` : ''}. Change or remove it in Settings.`
  return { ...m, note: [m.note, note].filter(Boolean).join(' ') }
})
ipcMain.handle('mappings:list', () => listMappings())
ipcMain.handle('mappings:save', (_e, m: Omit<SavedMatch, 'savedAt'>) => saveMapping(m))
ipcMain.handle('mappings:remove', (_e, title: string) => removeMapping(title))
ipcMain.handle('extras:choose', async (_e, kind: ExtraKind, isOne?: boolean) => {
  const picker = {
    theme: { title: 'Choose theme songs', name: 'Audio', types: AUDIO_EXTENSIONS },
    backdrops: { title: 'Choose theme videos', name: 'Videos', types: VIDEO_EXTENSIONS },
    images: { title: 'Choose backdrop images', name: 'Images', types: IMAGE_EXTENSIONS },
  }[kind]
  const opts: Electron.OpenDialogOptions = {
    title: picker.title,
    properties: isOne ? ['openFile'] : ['openFile', 'multiSelections'],
    filters: [{ name: picker.name, extensions: picker.types.map((x) => x.replace('.', '')) }],
  }
  const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  return res.canceled ? [] : res.filePaths
})
ipcMain.handle('extras:read', (_e, dir: string) => readExtras(dir))
ipcMain.handle('extras:preview', (_e, steps: ExtraStep[]) => previewExtras(steps))
ipcMain.handle('extras:apply', (_e, steps: ExtraStep[]) => applyExtras(steps))
ipcMain.handle('folder:preview', (_e, request: FolderMoveRequest) => planFolderMove(request))
ipcMain.handle('tmdb:search', (_e, req: SearchRequest) => search(req))
/** Set while applying, so Stop can interrupt it. */
let applying: AbortController | undefined
/** Set when the app was closed while applying: it quits once the file in progress has been let go. */
let isQuitting = false
ipcMain.handle('apply:cancel', () => applying?.abort())
ipcMain.handle('files:apply', async (e, items: ApplyItem[]) => {
  applying = new AbortController()
  const { signal } = applying
  try {
    return await applyAll({ items, signal, send: (channel, ...args) => void (e.sender.isDestroyed() || e.sender.send(channel, ...args)) })
  } finally {
    applying = undefined
    if (isQuitting) app.quit()
  }
})

const applyAll = async ({ items, signal, send }: { items: ApplyItem[]; signal: AbortSignal; send: (channel: string, ...args: unknown[]) => void }) => {
  const results: ApplyResult[] = []
  // Never touch a locked file, even if the window asked to.
  const locked = new Set(await lockStatus(items.map((i) => i.path)))

  // Folders whose videos all move to the same season folder move as one, with everything in them.
  // Their videos then get their tags and names where the folder ended up. The rest move one by one.
  const work = items.map((item) => ({ item, original: item.path }))
  const byDir = new Map<string, typeof work>()
  for (const w of work) if (w.item.move && !locked.has(w.item.path)) byDir.set(dirname(w.item.path), [...(byDir.get(dirname(w.item.path)) ?? []), w])
  const folders: { from: string; to: string }[] = []
  for (const [dir, group] of byDir) {
    if (signal.aborted) break
    const plan = await planFolderMove({ dir, items: withMove(group.map((w) => w.item)) })
    if (!plan.isWholeFolder || !plan.to || (await moveFolder({ from: dir, to: plan.to }))) continue
    for (const w of group) w.item = { ...w.item, path: pathAfterFolderMove(w.item.path, dir, plan.to), move: undefined }
    folders.push({ from: dir, to: plan.to })
    send('apply:folder', { from: dir, to: plan.to })
  }

  /** Set once a drive is found to be gone. Waiting for it again for every file left could take minutes. */
  const offline = new Map<string, ApplyResult>()
  for (let i = 0; i < work.length; i++) {
    const { item, original } = work[i]
    const where = item.path !== original ? { newPath: item.path, isMovedWithFolder: true } : {}
    const lost = offline.get(parse(item.path).root)
    if (locked.has(original)) results.push({ path: original, isOk: false, error: 'This file is locked. Unlock it to change it.', reason: 'fix' })
    else if (signal.aborted) results.push({ path: original, isOk: false, isCancelled: true, error: 'Not started: you stopped before this file.', ...where })
    else if (lost) results.push({ path: original, isOk: false, error: lost.error, reason: lost.reason, ...where })
    else {
      send('apply:current', i)
      const r = await applyItem(item, signal, (step, isOk) => send('apply:step', i, step, isOk))
      // Reported by the path the window knows, with where the video is now.
      results.push(item.path === original ? r : { ...r, path: original, newPath: r.newPath ?? item.path, isMovedWithFolder: true })
      if (r.reason === 'offline' && isDriveGone(item.path)) offline.set(parse(item.path).root, r)
    }
    if (!signal.aborted) send('apply:progress', i + 1, work.length)
  }
  // A stop that came after the last file changed nothing, so it doesn't count.
  return { results, folders, isCancelled: results.some((r) => r.isCancelled) }
}
ipcMain.handle('names:check', (_e, items: NameCheckItem[]) => checkNames(items))
ipcMain.handle('nfo:states', (_e, paths: string[]) => Promise.all(paths.map(nfoNextTo)))
ipcMain.handle('nfo:preview', (_e, request: NfoPreviewRequest) => previewNfo(request))
ipcMain.handle('locks:status', (_e, paths: string[]) => lockStatus(paths))
ipcMain.handle('locks:set', (_e, paths: string[], shouldLock: boolean) => setLocks(paths, shouldLock))
ipcMain.handle('locks:count', () => lockCount())
ipcMain.handle('locks:export', async () => {
  const res = await dialog.showSaveDialog(win!, {
    defaultPath: 'Video Metadata Tagger locks.json',
    filters: [{ name: 'Locks', extensions: ['json'] }],
  })
  return res.canceled || !res.filePath ? undefined : exportLocks(res.filePath)
})
ipcMain.handle('locks:import', async () => {
  const res = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Locks', extensions: ['json'] }] })
  return res.canceled ? undefined : importLocks(res.filePaths[0])
})
ipcMain.handle('open:external', (_e, url: string) => {
  if (url.startsWith('https://')) return shell.openExternal(url)
})

/** Shows a video selected in File Explorer or Finder, or opens a folder there. Returns what went wrong, if anything. */
ipcMain.handle('disk:show', async (_e, path: string, kind: 'file' | 'folder') => {
  if (!existsSync(path)) return `This ${kind} isn't there any more. Click Rescan.`
  if (kind === 'file') {
    shell.showItemInFolder(path)
    return undefined
  }
  // Only ever a folder: openPath on a file would run it.
  if (!statSync(path).isDirectory()) return "This isn't a folder."
  return (await shell.openPath(path)) || undefined
})

ipcMain.handle('app:uninstall-info', () => uninstallInfo())
ipcMain.handle('app:uninstall', (_e, shouldDeleteData: boolean) => uninstall(shouldDeleteData))

registerMediaScheme()
app.whenReady().then(() => {
  serveMedia()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quitting mid-apply stops the file being rewritten, then waits for it to be let go: its temporary copy is
// removed, and a video already renamed still gets its subtitles and .nfo.
app.on('before-quit', (e) => {
  if (!applying) return
  e.preventDefault()
  isQuitting = true
  applying.abort()
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
