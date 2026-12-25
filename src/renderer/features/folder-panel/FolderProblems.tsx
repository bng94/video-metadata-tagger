// The files in this folder that need review, grouped by what's off. It's worked out from the files
// themselves, so fixing one in its own panel takes it off the list here.

import { groupProblems, type Problem } from '@shared/problems'
import type { MediaFile } from '@/types'
import type { FileEdit } from '@utils/edits'
import Warning from '@components/ui/Warning'

interface FolderProblemsProps {
  files: MediaFile[]
  edits: Record<string, FileEdit>
  problems: Map<string, Problem>
  onOpenFile: (path: string) => void
}

const FolderProblems = ({ files, edits, problems, onOpenFile }: FolderProblemsProps) => {
  const found = files.flatMap((f) => (problems.has(f.path) ? [{ path: f.path, problem: problems.get(f.path)! }] : []))
  if (!found.length) return null
  const nameOf = new Map(files.map((f) => [f.path, f.name]))

  return (
    <Warning title={`${found.length} of ${files.length} file${files.length === 1 ? '' : 's'} need${found.length === 1 ? 's' : ''} review`}>
      {groupProblems(found).map(({ key, title, hint, isBad, paths }) => (
        <details key={key} className="problem-group">
          <summary>
            <span className={isBad ? 'text-bad' : undefined}>{title}</span>
            <span className="setting-detail">{hint}</span>
          </summary>
          <ul>
            {paths.map((path) => {
              const { kind, text } = problems.get(path)!
              // Files in the wrong folder start checked, so it's only worth saying for the ones that didn't.
              const isAccepted = kind !== 'folder' && !!edits[path]?.isIncluded
              return (
                <li key={path}>
                  <button type="button" onClick={() => onOpenFile(path)}>
                    <span>{nameOf.get(path)}</span>
                    <span className="setting-detail">
                      {text}
                      {isAccepted && ' · checked, applied as it is'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </details>
      ))}
    </Warning>
  )
}

export default FolderProblems
