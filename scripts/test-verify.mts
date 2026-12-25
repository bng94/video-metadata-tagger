// Tests for the check that runs after applying (src/shared/verify.ts).
import assert from 'node:assert/strict'
import { missingChanges } from '../src/shared/verify.ts'

const nfo = { kind: 'tv' as const, values: { title: 'The Fugitive Part 2' }, ids: {} }
const item = { newName: 'Show - S01E02.mp4', fields: { title: 'The Fugitive Part 2', artists: 'A;  B' }, nfo }
const file = { name: 'Show - S01E02.mp4', current: { title: 'The Fugitive Part 2', artists: 'A; B' }, hasNfo: true, nfoTitle: 'The Fugitive Part 2' }

assert.deepEqual(missingChanges({ item, file }), [], 'everything is there, spacing aside')
assert.deepEqual(missingChanges({ item }), ["The video wasn't found where it should be."])
assert.deepEqual(missingChanges({ item, file: { ...file, hasNfo: undefined, nfoTitle: undefined } }), ['It has no .nfo file.'])
assert.match(missingChanges({ item, file: { ...file, nfoTitle: 'The Fugitive (2)' } })[0], /title "The Fugitive \(2\)", not/)
assert.deepEqual(missingChanges({ item, file: { ...file, name: 'old.mp4' } }), ['It\'s still named "old.mp4".'])
assert.match(missingChanges({ item, file: { ...file, current: { title: 'Old' } } })[0], /^Not saved in the video: Title, /)
// A cleared field that's gone from the file is done; one still there isn't.
assert.deepEqual(missingChanges({ item: { fields: { subtitle: '' } }, file }), [])
assert.equal(missingChanges({ item: { fields: { subtitle: '' } }, file: { ...file, current: { subtitle: 'x' } } }).length, 1)
// No .nfo asked for: not having one isn't a problem.
assert.deepEqual(missingChanges({ item: { fields: {} }, file: { ...file, hasNfo: undefined } }), [])

console.log('verify: all passed')
