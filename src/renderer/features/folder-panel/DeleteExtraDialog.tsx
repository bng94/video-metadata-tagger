import { ownerOf, type ExtraPick } from '@shared/extras'
import { baseName, parentDir } from '@shared/library'
import Dialog from '@components/ui/Dialog'
import { TRASH_NAME } from '@utils/platform'

interface DeleteExtraDialogProps {
  /** What's asked about. With a new `path` it replaces the old file. */
  pick: ExtraPick & { removes: string }
  onCancel: () => void
  onConfirm: () => void
}

/** Asks before a theme song or backdrop is marked to be deleted or replaced. */
const DeleteExtraDialog = ({ pick: { kind, path, removes, isPermanent }, onCancel, onConfirm }: DeleteExtraDialogProps) => {
  const name = baseName(removes)
  const folder = baseName(ownerOf(removes))
  const what = kind === 'theme' ? 'theme song' : kind === 'images' ? 'backdrop image' : 'theme video'
  const title = path ? `Replace ${name}?` : isPermanent ? `Delete ${name}?` : `Move ${name} to the ${TRASH_NAME}?`
  return (
    <Dialog
      title={title}
      onClose={onCancel}
      footer={
        <>
          <span className="spacer" />
          <button className="btn" onClick={onCancel} autoFocus>
            Cancel
          </button>
          <button className="btn primary danger-fill" onClick={onConfirm}>
            {path ? 'Replace' : isPermanent ? 'Delete' : `Move to ${TRASH_NAME}`}
          </button>
        </>
      }
    >
      {path ? (
        <p>
          When you apply your changes, <strong>{baseName(path)}</strong> takes its place in {folder}. The current file is {isPermanent ? "permanently deleted. You can't undo that." : `moved to the ${TRASH_NAME}, where you can restore it.`}
        </p>
      ) : (
        <p>
          When you apply your changes, this {what} is {isPermanent ? 'permanently deleted' : 'removed'} from {folder}. {isPermanent ? "You can't undo that." : `You can restore it from the ${TRASH_NAME}.`}
        </p>
      )}
      <div className="file-box">
        <strong>{name}</strong>
        <span>{parentDir(removes)}</span>
      </div>
    </Dialog>
  )
}

export default DeleteExtraDialog
