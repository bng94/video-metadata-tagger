// A backdrop image or theme video, large, with what can be done to it.

import { useState, type ReactNode } from 'react'
import { mediaUrl, type ExtraKind } from '@shared/extras'
import { baseName, parentDir } from '@shared/library'
import Dialog from '@components/ui/Dialog'
import MediaPlayer from '@components/ui/MediaPlayer'

interface PreviewDialogProps {
  kind: Exclude<ExtraKind, 'theme'>
  /** The file that's shown: the new one when it replaces another. */
  path: string
  /** Which of the folder's images or videos this is, counted from 0. */
  index: number
  count: number
  onGoTo: (index: number) => void
  /** What happens to it when changes are applied. Missing while nothing is waiting. */
  waiting?: string
  onUndo: () => void
  /** Its name selector, while it's being renamed. */
  namePicker?: ReactNode
  onRename: () => void
  onReplace: () => void
  onRemove: () => void
  onClose: () => void
}

const PreviewDialog = ({ kind, path, index, count, onGoTo, waiting, onUndo, namePicker, onRename, onReplace, onRemove, onClose }: PreviewDialogProps) => {
  const [isPaused, setIsPaused] = useState(false)
  const [failedPath, setFailedPath] = useState<string>()
  const isImage = kind === 'images'
  const item = isImage ? 'image' : 'video'
  return (
    <Dialog
      title={baseName(path)}
      subtitle={`${isImage ? 'Backdrop image' : 'Theme video'} · ${parentDir(path)}`}
      onClose={onClose}
      isWide
      footer={
        <>
          {count > 1 && (
            <>
              <button className="btn" aria-label={`Previous ${item}`} title={`Previous ${item}`} onClick={() => onGoTo((index + count - 1) % count)}>
                ‹
              </button>
              <button className="btn" aria-label={`Next ${item}`} title={`Next ${item}`} onClick={() => onGoTo((index + 1) % count)}>
                ›
              </button>
              <span className="muted small">
                {index + 1} of {count}
              </span>
            </>
          )}
          <span className="spacer" />
          {waiting ? (
            <>
              <button className="btn" onClick={onUndo}>
                Undo
              </button>
              <button className="btn" onClick={onClose}>
                Close
              </button>
            </>
          ) : (
            <>
              <button className="btn" aria-expanded={!!namePicker} onClick={onRename}>
                Rename
              </button>
              <button className="btn" onClick={onReplace}>
                Replace…
              </button>
              <button className="btn" onClick={onRemove}>
                Remove
              </button>
            </>
          )}
        </>
      }
    >
      {waiting && <p className="preview-notice">{waiting} Nothing has changed on disk yet.</p>}
      <div className="preview-media">
        {!isImage && <MediaPlayer key={path} path={path} isVideo isPaused={isPaused} onPaused={setIsPaused} />}
        {isImage && failedPath !== path && <img src={mediaUrl(path)} alt={baseName(path)} onError={() => setFailedPath(path)} />}
        {isImage && failedPath === path && <p className="text-warn">This image can't be shown here. Jellyfin may still show it.</p>}
      </div>
      {namePicker}
    </Dialog>
  )
}

export default PreviewDialog
