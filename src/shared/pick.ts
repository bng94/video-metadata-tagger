// Chooses which TMDB search result a file is, and how sure that is. Only a 'high' pick starts checked.

import type { Confidence } from '@/types'
import { plainTitle, titleOverlap } from './titles.ts'

/** What a TMDB search settled on, and how sure it is. */
export interface SearchPick<T> {
  result?: T
  confidence: Confidence
  note?: string
}

const RANK: Record<Confidence, number> = { none: 0, check: 1, high: 2 }

export const yearOf = (date?: string) => (date ? Number(date.slice(0, 4)) || undefined : undefined)

/** Whether one of these names is exactly this title, apart from letter case, accents and punctuation. */
export const hasTitle = (names: (string | undefined)[], title: string): boolean => names.some((n) => !!n && plainTitle(n) === plainTitle(title))

/**
 * Whether a saved match is for another show or movie with this same name: "Doctor Who" saved as "Doctor Who (2005)",
 * for a file from 1963. A saved name that differs from the title was picked on purpose, so its year says nothing.
 */
export const isSavedForOtherYear = ({ savedName, title, year }: { savedName: string; title: string; year?: number }): boolean => {
  const saved = savedName.match(/^(.*) \((\d{4})\)$/)
  return !!saved && !!year && hasTitle([saved[1]], title) && Math.abs(Number(saved[2]) - year) > 1
}

interface TitleDoubtOptions {
  /** The episode's title in the filename. */
  fileTitle: string
  episode: number
  /** The season's episodes on TMDB. */
  episodes: { number: number; title: string }[]
}

/**
 * Whether the title in a filename belongs to another episode than its number does, as when "S07E10 - Hide" is
 * episode 9 on TMDB. Undefined when they agree. `other` is the episode that does have the title, if there is one.
 */
export const titleDoubt = ({ fileTitle, episode, episodes }: TitleDoubtOptions): { other?: number } | undefined => {
  const own = episodes.find((e) => e.number === episode)
  if (!own?.title || hasTitle([own.title], fileTitle)) return undefined
  const other = episodes.find((e) => e.number !== episode && hasTitle([e.title], fileTitle))?.number
  return other !== undefined || titleOverlap(own.title, fileTitle) === 0 ? { other } : undefined
}

interface ChooseOptions<T> {
  results: T[]
  wanted: string
  year?: number
  names: (r: T) => string[]
  date: (r: T) => string | undefined
  /** "show" or "movie", for the notes. */
  label: string
}

export const choose = <T extends { popularity: number }>({ results, wanted, year, names, date, label }: ChooseOptions<T>): SearchPick<T> => {
  if (!results.length) return { confidence: 'none' }
  const exact = results.filter((r) => hasTitle(names(r), wanted))
  if (year) {
    const pool = exact.length ? exact : results.filter((r) => names(r).some((n) => titleOverlap(n, wanted) >= 0.5))
    const sameYear = pool.filter((r) => yearOf(date(r)) === year)
    // TMDB often lists little-known films with the same name and year, so the most popular one is meant.
    if (sameYear.length) return { result: sameYear.toSorted((a, b) => b.popularity - a.popularity)[0], confidence: exact.length ? 'high' : 'check' }
  }
  if (exact.length === 1) {
    // The only one with this name, but from another year: maybe a remake TMDB doesn't have. A year off is common.
    const found = yearOf(date(exact[0]))
    if (year && found && Math.abs(found - year) > 1) {
      return { result: exact[0], confidence: 'check', note: `The filename says ${year}, but this ${label} is from ${found}. Check it is the right one.` }
    }
    return { result: exact[0], confidence: 'high' }
  }
  if (exact.length > 1) {
    const best = exact.toSorted((a, b) => b.popularity - a.popularity)[0]
    const years = exact.map((r) => yearOf(date(r))).filter(Boolean).join(', ')
    return {
      result: best,
      confidence: 'check',
      note: `${exact.length} ${label}s are called "${names(best)[0]}" (${years}). Picked the ${yearOf(date(best)) ?? 'most popular'} one.`,
    }
  }
  const top = results[0]
  const score = Math.max(...names(top).map((n) => titleOverlap(n, wanted)))
  return { result: top, confidence: score >= 0.5 ? 'check' : 'none', note: 'Closest match found. Check it is the right one.' }
}

/** Whether to ask AniList. Several shows with exactly this name ("Sherlock") are for the user to pick from, not for an anime with a similar one. */
export const shouldTryAnime = (pick: SearchPick<unknown>, isNamed: boolean): boolean => pick.confidence !== 'high' && !isNamed

/** A show found by an anime's title. Unsure unless the anime also goes by the name in the filename. */
export const fromAnime = <T>(pick: SearchPick<T>, title: string, isSameName: boolean): SearchPick<T> =>
  isSameName
    ? { ...pick, note: pick.note ?? `Matched using the English title "${title}".` }
    : { ...pick, confidence: pick.confidence === 'none' ? 'none' : 'check', note: `Closest match found, using the title "${title}". Check it is the right one.` }

interface AltOptions {
  title: string
  /** The other title there is: the folder's name, or the filename's own title. */
  altTitle: string
  /** The show found so far has exactly the first title's name. */
  isNamed: boolean
}

/**
 * Whether to search by the other title. One that shares no word with the first ("Monster S01E01" in a folder
 * called "New") may be about anything, so it never replaces a show with the first title's exact name.
 */
export const shouldTryAlt = (pick: SearchPick<unknown>, { title, altTitle, isNamed }: AltOptions): boolean =>
  pick.confidence !== 'high' && (!isNamed || titleOverlap(title, altTitle) > 0)

/** The surer of the two picks. One found by an unrelated title always has to be checked by the user. */
export const betterPick = <T>(pick: SearchPick<T>, alt: SearchPick<T>, { title, altTitle }: Omit<AltOptions, 'isNamed'>): SearchPick<T> => {
  if (RANK[alt.confidence] <= RANK[pick.confidence]) return pick
  if (titleOverlap(title, altTitle) > 0) return alt
  return { ...alt, confidence: 'check', note: `Matched by the name "${altTitle}", because "${title}" wasn't found for sure. Check it is the right one.` }
}
