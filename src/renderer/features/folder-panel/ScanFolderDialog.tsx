import { baseName, parentDir } from '@shared/library'
import Dialog from '@components/ui/Dialog'

interface ScanFolderDialogProps {
  /** The folders to add, all in the same series folder. */
  dirs: string[]
  onCancel: () => void
  onConfirm: () => void
}

/** Asks before folders the user didn't open are scanned and added to the list. */
const ScanFolderDialog = ({ dirs, onCancel, onConfirm }: ScanFolderDialogProps) => {
  const isOne = dirs.length === 1
  return (
    <Dialog
      title={isOne ? `Scan ${baseName(dirs[0])}?` : `Scan ${dirs.length} folders?`}
      onClose={onCancel}
      footer={
        <>
          <span className="spacer" />
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn primary" onClick={onConfirm} autoFocus>
            Scan and add
          </button>
        </>
      }
    >
      <p>
        The app reads the videos in {isOne ? 'this folder' : 'these folders'}, looks up their match, and adds them to the list. What you've set for the videos already there stays. No file changes until you apply.
      </p>
      <div className="file-box">
        {dirs.map((dir) => (
          <strong key={dir}>{baseName(dir)}</strong>
        ))}
        <span>{parentDir(dirs[0])}</span>
      </div>
    </Dialog>
  )
}

export default ScanFolderDialog
