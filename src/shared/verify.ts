// Checks a video read back from disk against what applying was asked to do to it.

import { FIELD_GROUPS, LIST_FIELDS, type FieldId } from './fields.ts'
import type { ApplyItem, MediaFile } from '../types'

const LABELS = new Map<FieldId, string>(FIELD_GROUPS.flatMap((g) => g.fields.map((f) => [f.id, f.label] as const)))

/**
 * A value as it would be written: trimmed, Windows line breaks made plain, and lists as "A; B".
 * The writer does the same, so two values that differ only in spacing write the same tag.
 */
export const asWritten = (id: FieldId, value: string): string => {
  const text = value.replace(/\r\n?/g, '\n').trim()
  return LIST_FIELDS.includes(id) ? text.split(';').map((v) => v.trim()).filter(Boolean).join('; ') : text
}

export interface VerifyRequest {
  item: Pick<ApplyItem, 'fields' | 'newName' | 'nfo'>
  /** The video as it is on disk now. Missing when it isn't where it should be. */
  file?: Pick<MediaFile, 'name' | 'current' | 'hasNfo' | 'nfoTitle'>
}

/** What was asked for but isn't on disk, in short lines. Empty when everything is there. */
export const missingChanges = ({ item, file }: VerifyRequest): string[] => {
  if (!file) return ["The video wasn't found where it should be."]
  const missing: string[] = []
  const newName = item.newName?.trim()
  if (newName && newName !== file.name) missing.push(`It's still named "${file.name}".`)

  const fields = (Object.entries(item.fields) as [FieldId, string][])
    .filter(([id, value]) => asWritten(id, value) !== asWritten(id, file.current[id] ?? ''))
    .map(([id]) => LABELS.get(id) ?? id)
  if (fields.length) missing.push(`Not saved in the video: ${fields.join(', ')}.`)

  if (item.nfo) {
    const title = item.nfo.values.title?.trim()
    if (!file.hasNfo) missing.push('It has no .nfo file.')
    else if (title && title !== file.nfoTitle) missing.push(`Its .nfo has the title "${file.nfoTitle ?? ''}", not "${title}".`)
  }
  return missing
}
