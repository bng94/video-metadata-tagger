// Checks where the Choose folder / Choose files pickers open. Run with: npm test
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startFolder } from '../src/main/files/startFolder.ts'

let failed = 0
const check = (name: string, got: unknown, want: unknown) => {
  if (got !== want) {
    failed++
    console.log(`FAIL ${name}\n  got:  ${String(got)}\n  want: ${String(want)}`)
  }
}

const root = mkdtempSync(join(tmpdir(), 'vmt-start-'))
const season = join(root, 'Show (2000)', 'Season 01')
mkdirSync(season, { recursive: true })
const video = join(season, 'Show (2000) - S01E01.mp4')
writeFileSync(video, '')

try {
  check('folder opens as itself', startFolder(season), season)
  check('file opens its folder', startFolder(video), season)
  check('renamed folder falls back to its parent', startFolder(join(root, 'Show (2000)', 'Season 02 - Gone')), join(root, 'Show (2000)'))
  check('missing file in a missing folder', startFolder(join(root, 'Gone', 'Deeper', 'a.mp4')), root)
  check('nothing picked yet', startFolder(undefined), undefined)
  check('drive that is gone', startFolder('Q:\\\\NoSuchDrive\\\\TV'), undefined)
} finally {
  rmSync(root, { recursive: true, force: true })
}

console.log(failed ? `${failed} failed` : 'start folder: all passed')
process.exit(failed ? 1 : 0)
