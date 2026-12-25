// Checks how a folder's problems are grouped and worded. Run with: npm test
import { groupProblems, type Problem } from '../src/shared/problems.ts'

const problem = (p: Partial<Problem> & Pick<Problem, 'kind'>): Problem => ({ label: '', text: '', detail: '', ...p })
const grouped = (problems: Problem[]) => groupProblems(problems.map((p, i) => ({ path: `${i}.mp4`, problem: p })))
const titles = (problems: Problem[]) => grouped(problems).map((g) => g.title).join(' | ')
const episodes = (...offsets: number[]) => offsets.map((offset) => problem({ kind: 'episode', offset }))
const inFolder = (place: string) => problem({ kind: 'folder', place })

const checks: [got: string, want: string][] = [
  [titles([]), ''],
  // A run of files numbered off by the same amount says so. One file, or a mix, doesn't.
  [titles(episodes(-1, -1, -1)), '3 titles match the episode before'],
  [titles(episodes(1, 1)), '2 titles match the episode after'],
  [titles(episodes(3, 3)), '2 titles match an episode 3 later'],
  [titles(episodes(-1)), '1 title matches another episode'],
  [titles(episodes(-1, 2)), '2 titles match another episode'],
  [grouped(episodes(-1, -1))[0].hint, 'The files may be numbered 1 too high. Open a file and use Change match to pick the right episode.'],
  [grouped(episodes(-1, 2))[0].hint, 'Open a file and use Change match to pick the right episode.'],
  // Each folder they belong in is its own group, the biggest first.
  [titles([inFolder('Season 2'), inFolder('Season 3'), inFolder('Season 3')]), '2 videos belong in Season 3 | 1 video belongs in Season 2'],
  [grouped([inFolder('Season 2'), inFolder('Season 3'), inFolder('Season 3')]).map((g) => g.paths.join()).join(' | '), '1.mp4,2.mp4 | 0.mp4'],
  [titles([problem({ kind: 'none', isBad: true })]), '1 file not found on TMDB'],
  [String(grouped([problem({ kind: 'none', isBad: true })])[0].isBad), 'true'],
  [titles([problem({ kind: 'missing' }), problem({ kind: 'missing' })]), "2 episodes aren't on TMDB"],
  [titles([problem({ kind: 'match' })]), '1 match may be wrong'],
  [titles([problem({ kind: 'several' }), problem({ kind: 'several' })]), '2 files hold more than one episode'],
]

let failed = 0
for (const [got, want] of checks) {
  if (got === want) continue
  failed++
  console.error(`FAIL: got ${got}\n     want ${want}`)
}
console.log(`${checks.length - failed} of ${checks.length} passed`)
if (failed) process.exit(1)
