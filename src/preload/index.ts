import { contextBridge, ipcRenderer } from 'electron'
import type { Api, ApplyStep } from '@/types'

const api: Api = {
  tokenStatus: () => ipcRenderer.invoke('token:status'),
  saveToken: (token) => ipcRenderer.invoke('token:save', token),
  clearToken: () => ipcRenderer.invoke('token:clear'),
  chooseFolder: (from) => ipcRenderer.invoke('folder:choose', from),
  scan: (folder, isRecursive) => ipcRenderer.invoke('folder:scan', folder, isRecursive),
  chooseFiles: (from) => ipcRenderer.invoke('files:choose', from),
  readFiles: (paths) => ipcRenderer.invoke('files:read', paths),
  lookup: (file, override) => ipcRenderer.invoke('tmdb:lookup', file, override),
  search: (req) => ipcRenderer.invoke('tmdb:search', req),
  apply: (items) => ipcRenderer.invoke('files:apply', items),
  checkNames: (items) => ipcRenderer.invoke('names:check', items),
  onApplyProgress: (cb) => {
    const listener = (_e: unknown, done: number, total: number) => cb(done, total)
    ipcRenderer.on('apply:progress', listener)
    return () => ipcRenderer.removeListener('apply:progress', listener)
  },
  onApplyCurrent: (cb) => {
    const listener = (_e: unknown, index: number) => cb(index)
    ipcRenderer.on('apply:current', listener)
    return () => ipcRenderer.removeListener('apply:current', listener)
  },
  onApplyStep: (cb) => {
    const listener = (_e: unknown, index: number, step: ApplyStep, isOk: boolean) => cb(index, step, isOk)
    ipcRenderer.on('apply:step', listener)
    return () => ipcRenderer.removeListener('apply:step', listener)
  },
  cancelApply: () => ipcRenderer.invoke('apply:cancel'),
  onApplyFolder: (cb) => {
    const listener = (_e: unknown, move: { from: string; to: string }) => cb(move)
    ipcRenderer.on('apply:folder', listener)
    return () => ipcRenderer.removeListener('apply:folder', listener)
  },
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
  showOnDisk: (path, kind) => ipcRenderer.invoke('disk:show', path, kind),
  nfoStates: (paths) => ipcRenderer.invoke('nfo:states', paths),
  nfoPreview: (request) => ipcRenderer.invoke('nfo:preview', request),
  lockStatus: (paths) => ipcRenderer.invoke('locks:status', paths),
  setLocks: (paths, shouldLock) => ipcRenderer.invoke('locks:set', paths, shouldLock),
  lockCount: () => ipcRenderer.invoke('locks:count'),
  exportLocks: () => ipcRenderer.invoke('locks:export'),
  importLocks: () => ipcRenderer.invoke('locks:import'),
  listMappings: () => ipcRenderer.invoke('mappings:list'),
  saveMapping: (m) => ipcRenderer.invoke('mappings:save', m),
  removeMapping: (title) => ipcRenderer.invoke('mappings:remove', title),
  folderMovePreview: (request) => ipcRenderer.invoke('folder:preview', request),
  chooseExtras: (kind, isOne) => ipcRenderer.invoke('extras:choose', kind, isOne),
  subfolders: (dir) => ipcRenderer.invoke('folder:subfolders', dir),
  readExtras: (dir) => ipcRenderer.invoke('extras:read', dir),
  previewExtras: (steps) => ipcRenderer.invoke('extras:preview', steps),
  applyExtras: (steps) => ipcRenderer.invoke('extras:apply', steps),
  uninstallInfo: () => ipcRenderer.invoke('app:uninstall-info'),
  uninstall: (shouldDeleteData) => ipcRenderer.invoke('app:uninstall', shouldDeleteData),
}

contextBridge.exposeInMainWorld('api', api)
