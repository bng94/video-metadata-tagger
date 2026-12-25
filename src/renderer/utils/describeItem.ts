// What applying will do to one video, part by part, for the review and the progress dialog.

import { FIELD_GROUPS, type FieldId } from '@shared/fields'
import { baseName } from '@shared/library'
import type { ApplyItem, ApplyStep } from '@/types'

const LABELS = new Map<FieldId, string>(FIELD_GROUPS.flatMap((g) => g.fields.map((f) => [f.id, f.label] as const)))

export interface ItemStep {
  id: ApplyStep
  /** Before it starts, e.g. "Write details". */
  todo: string
  /** While it's happening, e.g. "Writing details". */
  doing: string
  /** Once it's done, e.g. "Details written". */
  done: string
}

/** Whether applying gives this video another name. */
export const isRenamed = (item: ApplyItem): boolean => !!item.newName && item.newName !== baseName(item.path)

/** The fields that change, in the order of the file's Details tab, with their new values. */
export const fieldChanges = (item: ApplyItem): { id: FieldId; label: string; value: string }[] =>
  [...LABELS].flatMap(([id, label]) => (item.fields[id] === undefined ? [] : [{ id, label, value: item.fields[id] }]))

/**
 * The parts of this video's update, in the order the main process does them.
 * `isFolderMoved` says the video's folder already moved as a whole, so it has no move of its own left.
 */
export const describeItem = (item: ApplyItem, isFolderMoved = false): ItemStep[] => {
  const steps: ItemStep[] = []
  if (Object.keys(item.fields).length) steps.push({ id: 'details', todo: 'Write details', doing: 'Writing details', done: 'Details written' })
  if (isRenamed(item)) steps.push({ id: 'rename', todo: `Rename to ${item.newName}`, doing: `Renaming to ${item.newName}`, done: `Renamed to ${item.newName}` })
  if (item.move && !isFolderMoved) steps.push({ id: 'move', todo: 'Move into its Jellyfin folder', doing: 'Moving into its Jellyfin folder', done: 'Moved into its Jellyfin folder' })
  if (item.nfo) steps.push(item.hasNfo ? { id: 'nfo', todo: 'Update the .nfo', doing: 'Updating the .nfo', done: '.nfo updated' } : { id: 'nfo', todo: 'Create the .nfo', doing: 'Creating the .nfo', done: '.nfo created' })
  return steps
}
