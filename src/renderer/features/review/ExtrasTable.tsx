import { useEffect, useState } from 'react'
import { ownerOf, type ExtraStep, type PlannedExtra } from '@shared/extras'
import { isSeasonFolder } from '@shared/folderNames'
import { baseName } from '@shared/library'
import PreviewTable from '@components/ui/PreviewTable'
import { placeName } from '@utils/folders'
import { TRASH_NAME } from '@utils/platform'

/** What happens to each theme song and backdrop, with exact names, worked out from what's on disk now. */
const ExtrasTable = ({ steps }: { steps: ExtraStep[] }) => {
  const [plan, setPlan] = useState<PlannedExtra[]>()
  const key = JSON.stringify(steps)
  useEffect(() => {
    let isLive = true
    window.api.previewExtras(steps).then(
      (now) => isLive && setPlan(now),
      () => isLive && setPlan([]),
    )
    return () => {
      isLive = false
    }
    // key stands in for steps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const count = steps.reduce((n, s) => n + s.picks.length, 0)
  if (!plan) return <p className="small muted">Working out the changes to themes and backdrops…</p>
  if (!plan.length) return <p className="small text-warn">Couldn't work out the changes to themes and backdrops.</p>
  return (
    <section className="extras-review" aria-label="Themes and backdrops">
      <h3>Themes and backdrops</h3>
      <PreviewTable
        className="compare"
        summary={`${count} change${count === 1 ? '' : 's'}`}
        foldKey="review-extras"
        head={
          <>
            <th>File</th>
            <th className="col-place">Action</th>
            <th>Saved as</th>
          </>
        }
        rows={plan.map(({ dir, path, removes, renames, isPermanent, to }) => {
          const folder = !path && removes ? ownerOf(removes) : dir
          const oldFile = isPermanent ? 'permanently deleted' : `moved to the ${TRASH_NAME}`
          return (
            <tr key={`${dir} ${path} ${removes} ${renames}`}>
              <td title={path ?? removes ?? renames}>
                {baseName((path ?? removes ?? renames)!)}
                {path && removes && (
                  <div className="muted small">
                    Replaces {baseName(removes)}, which is {oldFile}
                  </div>
                )}
              </td>
              <td className="col-from">{renames ? 'Rename' : !path ? <span className="text-bad">{isPermanent ? 'Delete permanently' : `Move to ${TRASH_NAME}`}</span> : removes ? 'Replace' : 'Add'}</td>
              <td title={folder}>
                {placeName(folder, isSeasonFolder(baseName(folder)))}
                {to && `\\${to.replace('/', '\\')}`}
              </td>
            </tr>
          )
        })}
      />
    </section>
  )
}

export default ExtrasTable
