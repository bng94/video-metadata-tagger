// Reads, adds, renames, replaces and deletes theme music and backdrops. src/shared/extras.ts decides where each goes.

import { shell } from 'electron'
import { createHash } from 'node:crypto'
import { createReadStream, realpath as realpathOf } from 'node:fs'
import { access, constants, copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { promisify } from 'node:util'
import { AUDIO_EXTENSIONS, BACKDROPS_FOLDER, EXTRA_KINDS, IMAGE_EXTENSIONS, IMAGES_FOLDER, isBackdropImage, isThemeSong, ownerOf, planExtras, THEME_FOLDER, type ExtraStep, type FoundExtras, type PlannedExtra } from '@shared/extras'
import { VIDEO_EXTENSIONS } from '@shared/fields'
import type { ExtrasOutcome } from '@/types'
import { logChange } from '@main/files/writer'

const codeOf = (err: unknown) => (err as NodeJS.ErrnoException).code
const isThere = (path: string) => access(path).then(() => true, () => false)

/** A folder's files. Empty when there's no such folder. */
const filesIn = async (dir: string): Promise<{ name: string; path: string }[]> => {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries.filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => ({ name: e.name, path: join(dir, e.name) }))
  } catch (err) {
    if (codeOf(err) === 'ENOENT' || codeOf(err) === 'ENOTDIR') return []
    throw err
  }
}

const realpath = promisify(realpathOf.native)

/** Whether a folder is on a network drive, a mapped letter like "Y:" included. Windows has no Recycle Bin there. */
const isOnNetwork = async (dir: string): Promise<boolean> => {
  if (process.platform !== 'win32') return false
  return dir.startsWith('\\\\') || (await realpath(dir).catch(() => dir)).startsWith('\\\\')
}

/** The theme songs, backdrop videos and backdrop pictures a folder has. */
export const readExtras = async (dir: string): Promise<FoundExtras> => {
  try {
    const [own, songs, videos, images, isPermanent] = await Promise.all([filesIn(dir), filesIn(join(dir, THEME_FOLDER)), filesIn(join(dir, BACKDROPS_FOLDER)), filesIn(join(dir, IMAGES_FOLDER)), isOnNetwork(dir)])
    return {
      isPermanent,
      theme: [...own.filter((f) => isThemeSong(f.name)), ...songs.filter((f) => AUDIO_EXTENSIONS.includes(extname(f.name).toLowerCase()))].map((f) => f.path),
      backdrops: videos.filter((f) => VIDEO_EXTENSIONS.includes(extname(f.name).toLowerCase())).map((f) => f.path),
      images: [...own.filter((f) => isBackdropImage(f.name)), ...images.filter((f) => IMAGE_EXTENSIONS.includes(extname(f.name).toLowerCase()))].map((f) => f.path),
    }
  } catch {
    return { theme: [], backdrops: [], images: [], isUnreadable: true }
  }
}

/** Where everything goes, worked out from what's on disk now. Changes nothing. */
export const previewExtras = async (steps: ExtraStep[]): Promise<PlannedExtra[]> =>
  planExtras(steps, await Promise.all(steps.map(async ({ dir, was }) => readExtras(was && !(await isThere(dir)) ? was : dir))))

const hashOf = async (path: string): Promise<string> => {
  const hash = createHash('sha1')
  for await (const part of createReadStream(path)) hash.update(part as Buffer)
  return hash.digest('hex')
}

/** One of `paths` that's the very same file as `path`, under any name. */
const findCopy = async (path: string, paths: string[]): Promise<string | undefined> => {
  const { size } = await stat(path)
  for (const other of paths) {
    if (other.toLowerCase() === path.toLowerCase() || (await stat(other)).size !== size) continue
    if ((await hashOf(other)) === (await hashOf(path))) return other
  }
  return undefined
}

/** Stops unless this is a theme or backdrop that's there now, so nothing else can be renamed or deleted. */
const checkIsExtra = async (path: string) => {
  const owner = await readExtras(ownerOf(path))
  if (!EXTRA_KINDS.some((kind) => owner[kind].some((p) => p.toLowerCase() === path.toLowerCase()))) throw new Error("it isn't there anymore")
}

/** Deletes a theme or backdrop the way the user was told. */
const deleteFile = async (path: string, isPermanent?: boolean) => {
  await checkIsExtra(path)
  if (isPermanent) return rm(path)
  try {
    await shell.trashItem(path)
  } catch {
    throw new Error("it couldn't be moved to the Recycle Bin, so it was kept")
  }
}

/** Copies the new file in, and only then deletes the one it replaces, so there's always one of them. */
const addFile = async ({ path, to, removes, isPermanent }: { path: string; to: string; removes?: string; isPermanent?: boolean }) => {
  await mkdir(dirname(to), { recursive: true })
  if (!removes) return copyFile(path, to, constants.COPYFILE_EXCL)
  const tmp = join(dirname(to), `.${basename(to)}.vmt-tmp`)
  try {
    await copyFile(path, tmp)
    if ((await stat(tmp)).size !== (await stat(path)).size) throw new Error("the copy wasn't complete")
    // rename() would replace a file on Windows, so the name has to be free, or the old file's.
    if (to.toLowerCase() !== removes.toLowerCase() && (await isThere(to))) throw new Error(`${basename(to)} is already there`)
    await deleteFile(removes, isPermanent)
  } catch (err) {
    await rm(tmp, { force: true })
    throw err
  }
  // From here the copy is the only one, so it's never deleted.
  await rename(tmp, to).catch(() => {
    throw new Error(`the old file was deleted, but the new one couldn't be renamed. It's there as ${basename(tmp)}`)
  })
}

const renameFile = async (from: string, to: string) => {
  await checkIsExtra(from)
  if (from === to) return
  // rename() would replace a file on Windows. The same name in other letter case is the file itself.
  if (from.toLowerCase() !== to.toLowerCase() && (await isThere(to))) throw new Error(`${basename(to)} is already there`)
  await mkdir(dirname(to), { recursive: true })
  await rename(from, to)
}

/** What went wrong with one file, for the report. */
const warningFor = ({ path, removes, renames, dir }: PlannedExtra, err: unknown): string => {
  const why = codeOf(err) === 'ENOENT' ? "it isn't there anymore" : codeOf(err) === 'EEXIST' ? 'a file with that name is already there' : ['EBUSY', 'EPERM', 'EACCES'].includes(codeOf(err) ?? '') ? 'the file is in use or read-only' : err instanceof Error ? err.message : String(err)
  if (renames) return `${basename(renames)} wasn't renamed in ${basename(dir)}: ${why}.`
  if (!path) return `${basename(removes!)} wasn't deleted from ${basename(dir)}: ${why}.`
  return `${basename(path)} ${removes ? `didn't replace ${basename(removes)}` : "wasn't added"} in ${basename(dir)}: ${why}.`
}

/** Makes the picked changes. What can't be done is said in `warnings`, and leaves the files as they were. */
export const applyExtras = async (steps: ExtraStep[]): Promise<ExtrasOutcome> => {
  const done: PlannedExtra[] = []
  const warnings: string[] = []
  for (const extra of await previewExtras(steps)) {
    const { dir, kind, path, removes, renames, isPermanent } = extra
    try {
      if (path) {
        if (!(await isThere(dir))) throw new Error("the folder isn't there")
        const found = await readExtras(dir)
        if (found.isUnreadable) throw new Error("the folder can't be read")
        const copy = await findCopy(path, found[kind])
        if (copy) throw new Error(`the same file is already there as ${basename(copy)}`)
        await addFile({ path, to: join(dir, extra.to!), removes, isPermanent })
      } else if (renames) await renameFile(renames, join(dir, extra.to!))
      else if (removes) await deleteFile(removes, isPermanent)
      done.push(extra)
      logChange({ extras: { from: path ?? renames, isRename: !!renames, to: extra.to && join(dir, extra.to), removed: removes, isPermanent } })
    } catch (err) {
      warnings.push(warningFor(extra, err))
    }
  }
  return { done, warnings }
}
