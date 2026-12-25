// Tests for the dialog after applying and what "Try again" does (src/shared/applyReport.ts).
import assert from 'node:assert/strict'
import { groupProblems, mergeResults, partsOf, remainingItem, reportTitle } from '../src/shared/applyReport.ts'

const tally = (t: Partial<Parameters<typeof reportTitle>[0]>) => reportTitle({ total: 6, notUpdated: 0, partly: 0, stopped: 0, notes: 0, ...t })
assert.equal(tally({}), 'All 6 files updated')
assert.equal(tally({ total: 1 }), 'File updated')
assert.equal(tally({ total: 1, notUpdated: 1 }), 'File not updated')
assert.equal(tally({ total: 1, partly: 1 }), 'File partly updated')
assert.equal(tally({ notUpdated: 6 }), 'None of the 6 files were updated')
assert.equal(tally({ notUpdated: 1 }), '1 of 6 files not updated')
assert.equal(tally({ total: 3, notUpdated: 2 }), '2 of 3 files not updated')
assert.equal(tally({ partly: 1 }), '1 of 6 files partly updated')
assert.equal(tally({ partly: 6 }), 'All 6 files partly updated')
assert.equal(tally({ notUpdated: 1, partly: 2 }), '3 of 6 files not fully updated')
assert.equal(tally({ stopped: 4 }), 'Stopped: 2 of 6 files updated')
assert.equal(tally({ stopped: 3, notUpdated: 1 }), 'Stopped: 2 of 6 files updated')
assert.equal(tally({ notes: 1 }), 'All 6 files updated, 1 thing to check')
assert.equal(tally({ total: 0 }), 'Done')

const move = { kind: 'tv' as const, base: 'Power Rangers (1993)', season: 4 }
const item = { path: 'D:\\TV\\pr\\pr.s04e01.mp4', newName: 'Power Rangers (1993) - S04E01.mp4', fields: { title: 'A Zeo Beginning Part 1' }, nfo: { kind: 'tv' as const, values: {}, ids: {} }, move }
assert.deepEqual(partsOf(item), ['details', 'rename', 'move', 'nfo'])
assert.deepEqual(partsOf(item, true), ['details', 'rename', 'nfo'])
assert.deepEqual(partsOf({ path: item.path, fields: {}, newName: 'pr.s04e01.mp4' }), [], 'the name it has already is no change')

// Only what's missing is tried again.
const failed = { path: item.path, isOk: false, done: ['details' as const], reason: 'busy' as const }
const again = remainingItem({ item, result: failed })
assert.deepEqual([again.path, again.fields, again.newName, again.move], [item.path, {}, item.newName, move])
// From where its folder took it, without moving it a second time.
const taken = { ...failed, newPath: 'D:\\TV\\Season 4\\pr.s04e01.mp4', isMovedWithFolder: true }
assert.deepEqual([remainingItem({ item, result: taken }).path, remainingItem({ item, result: taken }).move], [taken.newPath, undefined])
// Everything again when it wasn't all there on disk.
assert.deepEqual(remainingItem({ item, result: { ...failed, isOk: true, done: ['details', 'rename', 'move', 'nfo'] }, isRedo: true }).fields, item.fields)

// A second try is put together with the first, by the path the file had at first.
const other = { path: 'D:\\TV\\pr\\b.mp4', isOk: true, done: ['rename' as const] }
const end = 'D:\\TV\\Season 4\\Power Rangers (1993) - S04E01.mp4'
const [merged, kept] = mergeResults([taken, other], [{ path: 'd:\\tv\\Season 4\\pr.s04e01.mp4', newPath: end, isOk: true, done: ['rename', 'nfo'] }])
assert.deepEqual([merged.path, merged.newPath, merged.isOk, merged.reason], [item.path, end, true, undefined])
assert.deepEqual(merged.done, ['details', 'rename', 'nfo'])
assert.equal(merged.isMovedWithFolder, true)
assert.equal(kept, other)
// A second failure keeps the parts done before it.
assert.deepEqual(mergeResults([failed], [{ path: item.path, isOk: false, done: [], reason: 'busy' }])[0].done, ['details'])

const nothing = [{ id: 'rename' as const, isDone: false }]
const half = [{ id: 'details' as const, isDone: true }, { id: 'rename' as const, isDone: false }]
assert.deepEqual(groupProblems([{ error: 'a', parts: nothing }, { error: 'b', parts: nothing }, { error: 'a', parts: [] }, { error: 'a', parts: half }]).map((g) => g.length), [2, 1, 1])

console.log('apply report: all tests passed')
