// Checks finding a show's season by its own name. Run with: npm test
import { seasonNamedIn } from '../src/shared/seasonNames.ts'

const RANGERS = [{ name: 'Season 1', number: 1 }, { name: 'Zeo', number: 4 }, { name: 'S.P.D.', number: 13 }, { name: 'Mystic Force', number: 14 }]
const find = (title: string, showNames: (string | undefined)[], seasons: { name?: string; number: number }[] = RANGERS) =>
  seasonNamedIn({ title, showNames, seasons })?.number

const cases: [string, unknown, unknown][] = [
  ['show name, then season name', find('Power Rangers Mystic Force', ['Power Rangers']), 14],
  ['with a colon', find('Power Rangers: Mystic Force', ['Power Rangers']), 14],
  ['with dots in the season name', find('Power Rangers S.P.D.', ['Power Rangers']), 13],
  ['one-word season name', find('Power Rangers Zeo', ['Power Rangers']), 4],
  ['through the original name', find('Pawa Zeo', ['Power Rangers', 'Pawa']), 4],
  ['the season has the whole title', find('Show The Return', ['Other'], [{ name: 'Show: The Return', number: 3 }]), 3],
  ['the show itself', find('Power Rangers', ['Power Rangers']), undefined],
  ['the show itself, with a season of that name', find('Severance', ['Severance'], [{ name: 'Severance', number: 1 }]), undefined],
  ['another show', find('Mystic Force', ['Akira'], [{ name: 'Season 1', number: 1 }]), undefined],
  ['only part of the season name', find('Power Rangers Mystic', ['Power Rangers']), undefined],
  ['a longer word than the show name', find('Power Rangersland Zeo', ['Power Rangers']), undefined],
  ['season without a name', find('Power Rangers Zeo', ['Power Rangers'], [{ number: 1 }]), undefined],
  ['show without an original name', find('Power Rangers Zeo', ['Power Rangers', undefined]), 4],
]

let failed = 0
for (const [label, got, want] of cases) {
  const isOk = got === want
  if (!isOk) failed++
  console.log(`${isOk ? 'ok  ' : 'FAIL'} ${label}${isOk ? '' : `\n     got  ${got}\n     want ${want}`}`)
}
console.log(failed ? `\n${failed} failed` : '\nseason names: all passed')
if (failed) process.exit(1)
