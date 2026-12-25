// Specials left where they are ("Let me decide"): which season they stay with. A folder that moves
// takes them along, so they need the same season folder as the episodes around them.

import { seasonStyleOf } from './folderNames.ts'
import { baseName, type MoveTarget } from './library.ts'

/** The season folder a special stays in, named as its episodes' folder is. */
export type SpecialHome = Pick<MoveTarget, 'season' | 'seasonTitle' | 'seasonLabel' | 'isSeasonPadded' | 'isLabelDefault'>

interface SpecialHomeOptions {
  /** The folder the special is in. */
  dir: string
  /** Where the regular episodes of the same show in that folder go. */
  episodes: MoveTarget[]
}

const homeOf = ({ season, seasonTitle, seasonLabel, isSeasonPadded, isLabelDefault }: MoveTarget): SpecialHome => ({ season, seasonTitle, seasonLabel, isSeasonPadded, isLabelDefault })

/**
 * The season a special stays with: its season folder's, or the one season of the episodes next to it.
 * Null when neither says (it then never moves by itself), and undefined in a specials folder, where it
 * already belongs.
 *
 * @example specialHome({ dir: 'T:\\Show (2010)\\Season 04', episodes: [] }) // { season: 4, isSeasonPadded: true, ... }
 */
export const specialHome = ({ dir, episodes }: SpecialHomeOptions): SpecialHome | null | undefined => {
  const folder = seasonStyleOf(baseName(dir))
  if (folder?.season === 0) return undefined
  if (folder) {
    const episode = episodes.find((e) => e.season === folder.season)
    return episode ? homeOf(episode) : { season: folder.season, seasonLabel: folder.label || undefined, isSeasonPadded: folder.isPadded || undefined }
  }
  const seasons = new Set(episodes.map((e) => e.season))
  return seasons.size === 1 && episodes[0].season ? homeOf(episodes[0]) : null
}
