// Checks for clashing and shared names in Review. Run with: npm test
import { findNameProblems } from '../src/shared/nameCheck.ts'

const SHOW = 'T:\\TV\\Show (2000)'
const S1 = `${SHOW}\\Season 1`
const S3 = `${SHOW}\\Season 3`
const FLAT = 'T:\\TV\\Rips'
const plan = (path: string, to: string, start = path) => ({ path, start, to })
const check = (videos: string[], planned: ReturnType<typeof plan>[], series = [SHOW]) => findNameProblems({ videos, planned, series })
const kinds = (r: ReturnType<typeof check>) => r.shared.map((s) => `${s.kind}:${s.paths.length}`).join(',')

const twins = [`${S1}\\Show - S01E01.mp4`, `${S1}\\Show - S01E01.m4v`]
const e1 = `${S3}\\a.mp4`
const e2 = `${S3}\\b.mp4`
const next = `${S3}\\Show - S03E01.mp4`
const swap = check([e1, e2], [plan(e1, `${S3}\\c.mp4`), plan(e2, e1)])
const same = check([e1, e2], [plan(e1, next), plan(e2, next)])
const onDisk = check([e1, next], [plan(e1, next.toUpperCase())])
const parting = check([`${FLAT}\\x.mp4`, `${FLAT}\\x.m4v`], [plan(`${FLAT}\\x.m4v`, `${S1}\\Show - S01E02.m4v`), plan(`${FLAT}\\x.mp4`, `${S1}\\Show - S01E01.mp4`)])
const wholeFolder = check([`${FLAT}\\x.mp4`], [plan(`${FLAT}\\x.mp4`, next, `${S3}\\x.mp4`)])

const cases: [string, string][] = [
  // Only season 3 is being changed; the pair in season 1 is still found.
  [kinds(check([...twins, e1], [plan(e1, next)])), 'folder:2'],
  [kinds(check([e1], [plan(e1, next)])), ''],
  // A rename that creates a pair with a video that isn't being changed.
  [kinds(check([e1, `${S3}\\Show - S03E01.m4v`], [plan(e1, next)])), 'folder:2'],
  // The same new name: the first gets it, the second is skipped and stays as it is.
  [JSON.stringify(same.taken), JSON.stringify({ [e2]: e1 })],
  [kinds(same), ''],
  [JSON.stringify(onDisk.taken), JSON.stringify({ [e1]: next })],
  // A name that's free by the time it's needed is fine, and so is a change of letter case.
  [JSON.stringify(swap.taken), '{}'],
  [JSON.stringify(check([e1], [plan(e1, `${S3}\\A.mp4`)]).taken), '{}'],
  // Shared until now, different after: the first one changed takes the subtitles.
  [kinds(parting), 'parting:2'],
  [String(parting.shared[0].taker), `${FLAT}\\x.m4v`],
  // The same episode in two seasons' folders counts; "Episode 01" in each season doesn't, nor does another series.
  [kinds(check([`${S1}\\Show - S03E01.m4v`, e1], [plan(e1, next)])), 'elsewhere:2'],
  [kinds(check([`${S1}\\Episode 01.mp4`, `${S3}\\Episode 01.mp4`], [])), ''],
  [kinds(check([`${S1}\\S01E01.mp4`, 'T:\\TV\\Other\\Season 1\\S01E01.mp4'], [], [SHOW, 'T:\\TV\\Other'])), ''],
  [JSON.stringify(wholeFolder), JSON.stringify({ taken: {}, shared: [] })],
]

let failed = 0
for (const [got, want] of cases) {
  const ok = got === want
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${got}${ok ? '' : `\n     want ${want}`}`)
}
console.log(failed ? `\n${failed} failed` : '\nnamecheck: all passed')
if (failed) process.exit(1)
