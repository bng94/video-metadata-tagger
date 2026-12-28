// Checks that a drive that's off is told apart from a missing file, without a long wait. Run with: npm test
import { createFinder } from '../src/main/files/drives.ts'

let failed = 0
const check = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++
    console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`)
  }
}

const asked: string[] = []
const files = new Set(['c:\\', 'C:\\TV\\here.mp4', 'D:\\TV\\here.mp4'])
let giveUp: (err: Error) => void = () => undefined
const fakeCheck = (path: string): Promise<unknown> => {
  asked.push(path)
  if (path.startsWith('\\\\')) return new Promise((_done, fail) => (giveUp = fail))
  if (path === 'd:\\') return Promise.reject(Object.assign(new Error('denied'), { code: 'EACCES' }))
  return files.has(path) ? Promise.resolve() : Promise.reject(Object.assign(new Error('none'), { code: 'ENOENT' }))
}
const find = createFinder({ check: fakeCheck, waitMs: 50 })
const look = async (...paths: string[]) => {
  const { missing, unknown } = await find(paths)
  return { missing: [...missing], unknown: [...unknown] }
}

const away = ['\\\\nas\\TV\\a.mp4', '\\\\NAS\\TV\\b.mp4']
check('there and not there', await look('C:\\TV\\here.mp4', 'C:\\TV\\gone.mp4'), { missing: ['C:\\TV\\gone.mp4'], unknown: [] })
check('drive that is gone', await look('Q:\\a.mp4', 'Q:\\b.mp4'), { missing: ['Q:\\a.mp4', 'Q:\\b.mp4'], unknown: [] })
check('locked top folder still counts as there', await look('D:\\TV\\here.mp4', 'D:\\TV\\gone.mp4'), { missing: ['D:\\TV\\gone.mp4'], unknown: [] })
check('no paths', await look(), { missing: [], unknown: [] })

asked.length = 0
check('silent drive', await look(...away), { missing: [], unknown: away })
check('still silent', await look(...away), { missing: [], unknown: away })
check('asked once for both files and both looks', asked.length, 1)
giveUp(new Error('timed out'))
await new Promise((done) => setTimeout(done, 5))
check('gave up after the wait: gone from then on', await look(...away), { missing: away, unknown: [] })

if (failed) {
  console.log(`\n${failed} failed`)
  process.exit(1)
}
console.log('drives: all passed')
