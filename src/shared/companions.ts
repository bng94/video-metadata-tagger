// Which files belong to a video, so they follow it when it's renamed or moved.

/** Subtitles, .nfo files and artwork. */
const COMPANION_EXTS = new Set(['.srt', '.ass', '.ssa', '.sub', '.idx', '.vtt', '.sup', '.smi', '.nfo', '.vsmeta', '.jpg', '.jpeg', '.png', '.webp', '.tbn'])
/** Jellyfin and Kodi episode images: "Old-thumb.jpg" and the like. */
const IMAGE_SUFFIX = /^-(thumb|poster|fanart|landscape|banner|clearart)\.(jpe?g|png|webp)$/i

const extOf = (name: string) => (name.lastIndexOf('.') > 0 ? name.slice(name.lastIndexOf('.')) : '')
const stemOf = (name: string) => name.slice(0, name.length - extOf(name).length)
/** Whether `name` starts with `start`, whatever the letter case, as on Windows. */
const hasStart = (name: string, start: string) => name.toLowerCase().startsWith(start.toLowerCase())

interface CompanionOptions {
  /** The file that may belong to the video. */
  name: string
  oldName: string
  newName: string
  /** The other videos in the folder. "Show.Extra.srt" belongs to Show.Extra.mp4 when that's there, not to Show.mp4. */
  otherVideos: string[]
}

/**
 * The name a file gets when its video is renamed, or undefined when it isn't the video's:
 *   "Old.mp4.vsmeta" (Synology) -> "New.mp4.vsmeta"
 *   "Old.srt", "Old.en.srt"     -> "New.srt", "New.en.srt"
 *   "Old.nfo", "Old-thumb.jpg"  -> "New.nfo", "New-thumb.jpg"
 */
export const companionName = ({ name, oldName, newName, otherVideos }: CompanionOptions): string | undefined => {
  if (hasStart(name, oldName + '.')) return newName + name.slice(oldName.length)
  const oldBase = stemOf(oldName)
  const rest = name.slice(oldBase.length)
  const isOurs = hasStart(name, oldBase) && ((rest.startsWith('.') && COMPANION_EXTS.has(extOf(name).toLowerCase())) || IMAGE_SUFFIX.test(rest))
  if (!isOurs) return undefined
  const isAnothers = otherVideos.map(stemOf).some((stem) => stem.length > oldBase.length && (hasStart(name, stem + '.') || hasStart(name, stem + '-')))
  return isAnothers ? undefined : stemOf(newName) + rest
}
