// Finds a show's season by its own name. IMDb lists some seasons as shows ("Power Rangers Mystic
// Force"), where TMDB has a season called "Mystic Force" in the show "Power Rangers".

import { plainTitle } from './titles.ts'

interface SeasonNameOptions<S> {
  /** The title to look for: "Power Rangers Mystic Force". */
  title: string
  /** The show's names: "Power Rangers", and its original name. */
  showNames: (string | undefined)[]
  seasons: S[]
}

/** The season whose name, alone or after the show's name, is the title. */
export const seasonNamedIn = <S extends { name?: string }>({ title, showNames, seasons }: SeasonNameOptions<S>): S | undefined => {
  const wanted = plainTitle(title)
  const shows = showNames.filter((n): n is string => !!n)
  // The title is the show itself.
  if (shows.some((show) => plainTitle(show) === wanted)) return undefined
  // Show and season are joined first: "Rangers S.P.D." comes out differently from "Rangers" and "S.P.D." apart.
  return seasons.find(({ name }) => !!name && [name, ...shows.map((show) => `${show} ${name}`)].some((n) => plainTitle(n) === wanted))
}
