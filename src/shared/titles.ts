// Comparing titles from filenames with titles on TMDB.

/**
 * A title with letter case, accents and punctuation ignored: "Pokémon: The Movie" -> "pokemon the movie".
 * Letters of every alphabet count, or two different Japanese titles would both come out empty and look the same.
 */
export const plainTitle = (title: string): string => {
  const plain = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    // Puts Japanese and Korean letters back together after the accents are gone.
    .normalize('NFC')
    .toLowerCase()
    .replace(/&/g, 'and')
    // Filenames often leave the apostrophe out, or put a space there: "Greys Anatomy", "Grey s Anatomy".
    .replace(/['’‘`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/(\p{L}{2}) s(?= |$)/gu, '$1s')
    .trim()
  // A title of only symbols is compared as it is.
  return plain || title.trim()
}

/** How many words two titles share, from 0 (none) to 1 (all). */
export const titleOverlap = (a: string, b: string): number => {
  const wordsA = new Set(plainTitle(a).split(' '))
  const wordsB = new Set(plainTitle(b).split(' '))
  const shared = [...wordsA].filter((w) => wordsB.has(w)).length
  return shared / Math.max(wordsA.size, wordsB.size, 1)
}
