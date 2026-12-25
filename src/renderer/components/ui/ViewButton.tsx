import { useState } from 'react'

interface ViewButtonProps {
  path: string
  /** A file is shown selected in its folder; a folder is opened. */
  kind: 'file' | 'folder'
}

const FILE_MANAGER = /mac/i.test(navigator.platform) ? 'Finder' : /win/i.test(navigator.platform) ? 'File Explorer' : 'the file manager'

/** "View file" or "View folder", in File Explorer or Finder. */
const ViewButton = ({ path, kind }: ViewButtonProps) => {
  // Kept with its path, so an error never shows for the next file picked.
  const [failed, setFailed] = useState<{ path: string; error: string }>()
  const view = async () => {
    const error = await window.api.showOnDisk(path, kind)
    setFailed(error ? { path, error } : undefined)
  }
  return (
    <>
      {failed?.path === path && (
        <span className="small text-bad" role="alert">
          {failed.error}
        </span>
      )}
      <button className="btn small" title={kind === 'file' ? `Shows this file in ${FILE_MANAGER}` : `Opens this folder in ${FILE_MANAGER}`} onClick={() => void view()}>
        {kind === 'file' ? 'View file' : 'View folder'}
      </button>
    </>
  )
}

export default ViewButton
