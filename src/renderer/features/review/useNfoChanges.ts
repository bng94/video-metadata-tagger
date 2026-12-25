import { useEffect, useState } from 'react'
import type { ApplyItem } from '@/types'
import { diffLines, linesOf } from '@shared/lineDiff'

export interface NfoChange {
  added: number
  removed: number
  /** Someone else's .nfo, say a release group's, which the app never writes over. */
  isLeftAlone?: boolean
  hasFailed?: boolean
}

/** How many .nfo files are read at a time. */
const PARALLEL = 6

const changeOf = async (item: ApplyItem): Promise<NfoChange> => {
  try {
    const { current, xml } = await window.api.nfoPreview({ path: item.path, newName: item.newName, data: item.nfo })
    if (!xml) return { added: 0, removed: 0, isLeftAlone: true }
    if (current === undefined) return { added: linesOf(xml).length, removed: 0 }
    const lines = diffLines(current, xml)
    const count = (kind: 'added' | 'removed') => lines.filter((l) => l.kind === kind).length
    return { added: count('added'), removed: count('removed') }
  } catch {
    return { added: 0, removed: 0, hasFailed: true }
  }
}

/** Lines each .nfo gains and loses, by path, compared with what's on disk. Filled in as they're read, once `isOn`. */
export const useNfoChanges = (items: ApplyItem[], isOn: boolean): Map<string, NfoChange> => {
  const wanted = items.filter((i) => i.nfo)
  const key = JSON.stringify(wanted.map((i) => [i.path, i.newName, i.nfo]))
  const [changes, setChanges] = useState(new Map<string, NfoChange>())
  useEffect(() => {
    if (!isOn) return
    let isLive = true
    setChanges(new Map())
    const queue = [...wanted]
    const worker = async () => {
      for (let item = queue.shift(); item && isLive; item = queue.shift()) {
        const { path } = item
        const change = await changeOf(item)
        if (isLive) setChanges((all) => new Map(all).set(path, change))
      }
    }
    for (let i = 0; i < PARALLEL; i++) void worker()
    return () => {
      isLive = false
    }
    // key stands in for wanted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, isOn])
  return changes
}
