// Compares two texts line by line, like a GitHub diff.

export interface DiffLine {
  kind: 'same' | 'removed' | 'added'
  text: string
  /** Line number in the current file. Missing on added lines. */
  oldNumber?: number
  /** Line number in the new version. Missing on removed lines. */
  newNumber?: number
  /** The part of a changed line that differs from the line it replaces, as [start, end). */
  mark?: [number, number]
}

/** Lines without their line breaks. A byte order mark and a final line break aren't content. */
export const linesOf = (text: string): string[] => {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  if (lines.at(-1) === '') lines.pop()
  return lines
}

const tagOf = (line: string) => /^\s*<([\w:.-]+)/.exec(line)?.[1]

/** Marks what differs between a removed line and the added line that takes its place. Only for the same tag. */
const markPair = (a: DiffLine, b: DiffLine) => {
  const tag = tagOf(a.text)
  if (!tag || tag !== tagOf(b.text)) return
  const max = Math.min(a.text.length, b.text.length)
  let start = 0
  while (start < max && a.text[start] === b.text[start]) start++
  let end = 0
  while (end < max - start && a.text[a.text.length - 1 - end] === b.text[b.text.length - 1 - end]) end++
  if (a.text.length - end > start) a.mark = [start, a.text.length - end]
  if (b.text.length - end > start) b.mark = [start, b.text.length - end]
}

export const diffLines = (before: string, after: string): DiffLine[] => {
  const a = linesOf(before)
  const b = linesOf(after)
  // lcs[i][j]: how many lines a[i..] and b[j..] have in common, in order.
  const lcs = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }

  const out: DiffLine[] = []
  let removed: DiffLine[] = []
  let added: DiffLine[] = []
  /** Ends a run of changes: what's removed first, then what's added. */
  const flush = () => {
    // Pair each removed line with the first unpaired added line of the same tag.
    const open = [...added]
    for (const r of removed) {
      const at = open.findIndex((x) => tagOf(x.text) === tagOf(r.text))
      if (at >= 0) markPair(r, open.splice(at, 1)[0])
    }
    out.push(...removed, ...added)
    removed = []
    added = []
  }
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      flush()
      out.push({ kind: 'same', text: a[i], oldNumber: ++i, newNumber: ++j })
    } else if (j >= b.length || (i < a.length && lcs[i + 1][j] >= lcs[i][j + 1])) {
      removed.push({ kind: 'removed', text: a[i], oldNumber: ++i })
    } else {
      added.push({ kind: 'added', text: b[j], newNumber: ++j })
    }
  }
  flush()
  return out
}
