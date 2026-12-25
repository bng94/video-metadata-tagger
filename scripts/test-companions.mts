// Checks which files follow a video when it's renamed. Run with: npm test
import { companionName } from '../src/shared/companions.ts'

const name = (file: string, others: string[] = [], oldName = 'Show.mp4') => companionName({ name: file, oldName, newName: 'New.mp4', otherVideos: [oldName, ...others] })

const cases: [string | undefined, string | undefined][] = [
  [name('Show.srt'), 'New.srt'],
  [name('Show.en.srt'), 'New.en.srt'],
  [name('Show.mp4.vsmeta'), 'New.mp4.vsmeta'],
  [name('Show-thumb.jpg'), 'New-thumb.jpg'],
  // Windows ignores letter case.
  [name('show.SRT'), 'New.SRT'],
  // Another video's files stay with it.
  [name('Show.Part2.srt', ['Show.Part2.mp4']), undefined],
  [name('Show.Part2.srt'), 'New.Part2.srt'],
  [name('Showtime.srt'), undefined],
  [name('Show.txt'), undefined],
  [name('Show.mkv', ['Show.mkv']), undefined],
]

let failed = 0
for (const [got, want] of cases) {
  const isOk = got === want
  if (!isOk) failed++
  console.log(`${isOk ? 'ok  ' : 'FAIL'} ${got}${isOk ? '' : `\n     want ${want}`}`)
}
console.log(failed ? `\n${failed} failed` : '\ncompanions: all passed')
if (failed) process.exit(1)
