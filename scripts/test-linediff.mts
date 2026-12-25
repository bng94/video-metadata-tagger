// Checks for the line diff in the .nfo preview. Run with: npm test
import { diffLines } from '../src/shared/lineDiff.ts'

let failed = 0
const check = (name: string, ok: boolean, detail: unknown = '') => {
  if (!ok) {
    failed++
    console.log(`FAIL ${name}\n${JSON.stringify(detail, null, 1)}`)
  }
}
const show = (a: string, b: string) => diffLines(a, b).map((l) => ({ same: ' ', removed: '-', added: '+' })[l.kind] + l.text)

check('identical', diffLines('a\nb\n', 'a\nb\n').every((l) => l.kind === 'same'))
check('line endings and BOM are not changes', diffLines('\uFEFFa\r\nb\r\n', 'a\nb').every((l) => l.kind === 'same'))
check('replaced', show('a\nb\nc', 'a\nx\nc').join('|') === ' a|-b|+x| c', show('a\nb\nc', 'a\nx\nc'))
check('added at the end', show('a', 'a\nb').join('|') === ' a|+b')
check('removed', show('a\nb\nc', 'a\nc').join('|') === ' a|-b| c')
check('removed before added', show('a\nb', 'x\ny').join('|') === '-a|-b|+x|+y', show('a\nb', 'x\ny'))
check('from empty', show('', 'a\nb').join('|') === '+a|+b', show('', 'a\nb'))

const numbered = diffLines('a\nb\nc', 'a\nx\ny\nc')
check('line numbers', numbered.at(-1)!.oldNumber === 3 && numbered.at(-1)!.newNumber === 4, numbered)

// The differing part is marked, for the same tag only.
const [r, a] = diffLines('  <year>2013</year>', '  <year>2011</year>')
check('mark', r.text.slice(...r.mark!) === '3' && a.text.slice(...a.mark!) === '1', [r, a])
const grown = diffLines('<title>Rose</title>', '<title>Rose Tyler</title>')
check('mark only where text was added', !grown[0].mark && grown[1].text.slice(...grown[1].mark!) === ' Tyler', grown)
check('no mark across tags', diffLines('<a>1</a>', '<b>1</b>').every((l) => !l.mark))

console.log(failed ? `${failed} failed` : 'line diff: all passed')
process.exit(failed ? 1 : 0)
