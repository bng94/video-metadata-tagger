// Checks for building and merging .nfo files. Run with: npm test
import { buildNfo, nfoPlacementOf, nfoSpotConflictOf, nfoTitleOf, planNfo, type NfoData } from '../src/shared/nfo.ts'

/** What an existing .nfo becomes. Undefined when it's left alone. */
const mergeNfo = (existing: string, data: NfoData) => planNfo(existing, data).xml

let failed = 0
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) {
    failed++
    console.log(`FAIL ${name}\n${detail}`)
  }
}

// A new episode .nfo.
const fresh = buildNfo({
  kind: 'tv',
  values: { title: 'The Bells of Saint John', show: 'Doctor Who', season: '7', episode: '6', genre: 'Drama; Sci-Fi & Fantasy', artists: 'Matt Smith; Jenna Coleman', subtitle: 'ignored' },
  ids: { tmdb: 64226, imdb: 'tt2617006' },
})
check('fresh root', fresh.includes('<episodedetails>') && fresh.trim().endsWith('</episodedetails>'), fresh)
check('fresh escapes &', fresh.includes('<genre>Sci-Fi &amp; Fantasy</genre>'), fresh)
check('fresh actors', fresh.includes('<name>Jenna Coleman</name>'), fresh)
check('fresh default id', fresh.includes('<uniqueid type="tmdb" default="true">64226</uniqueid>'), fresh)
check('fresh no subtitle', !fresh.includes('ignored'), fresh)

// A movie .nfo leaves out the TV-only tags.
const movie = buildNfo({ kind: 'movie', values: { title: 'Spirited Away', season: '1' }, ids: {} })
check('movie root', movie.includes('<movie>') && !movie.includes('<season>'), movie)

// Merging keeps unknown tags, replaces managed ones, removes cleared ones, leaves missing ones alone.
const existing = `\uFEFF<?xml version="1.0" encoding="UTF-8"?>
<episodedetails>
  <title>Old title</title>
  <plot>Old plot</plot>
  <thumb aspect="thumb">http://example/x.jpg</thumb>
  <genre>Old</genre>
  <genre>Older</genre>
  <mpaa>TV-PG</mpaa>
  <actor>
    <name>Matt Smith</name>
    <role>The Doctor</role>
  </actor>
  <uniqueid type="tvdb" default="true">4517476</uniqueid>
  <uniqueid type="tmdb">1</uniqueid>
  <lockdata>true</lockdata>
</episodedetails>
`
const merged = mergeNfo(existing, {
  kind: 'tv',
  values: { title: 'The Bells of Saint John', genre: 'Drama', comment: '', artists: 'Matt Smith', season: '7' },
  ids: { tmdb: 64226, imdb: 'tt2617006' },
})!
check('merge result', !!merged)
check('merge title replaced', merged.includes('<title>The Bells of Saint John</title>') && !merged.includes('Old title'), merged)
check('merge plot cleared', !merged.includes('<plot>'), merged)
check('merge genres replaced', merged.includes('<genre>Drama</genre>') && !merged.includes('Older'), merged)
check('merge keeps thumb', merged.includes('<thumb aspect="thumb">http://example/x.jpg</thumb>'), merged)
check('merge keeps untouched mpaa', merged.includes('<mpaa>TV-PG</mpaa>'), merged)
check('merge keeps actor role', merged.includes('<role>The Doctor</role>'), merged)
check('merge keeps lockdata', merged.includes('<lockdata>true</lockdata>'), merged)
check('merge adds season', merged.includes('<season>7</season>'), merged)
check('merge replaces tmdb id', merged.includes('<uniqueid type="tmdb">64226</uniqueid>') && !merged.includes('>1</uniqueid>'), merged)
check('merge keeps tvdb default', merged.includes('<uniqueid type="tvdb" default="true">4517476</uniqueid>'), merged)
check('merge adds imdb', merged.includes('<uniqueid type="imdb">tt2617006</uniqueid>'), merged)
check('merge no blank lines', !/\n\s*\n/.test(merged), merged)

// Tags that already have the right value stay exactly as written, whatever their indentation or line breaks.
const tabbed = '<episodedetails>\r\n\t<title>Tom &apos;n&apos; Jo</title>\r\n\t<genre>Drama</genre>\r\n</episodedetails>\r\n'
check('unchanged stays as written', mergeNfo(tabbed, { kind: 'tv', values: { title: "Tom 'n' Jo", genre: 'Drama' }, ids: {} }) === tabbed)
const tabAdded = mergeNfo(tabbed, { kind: 'tv', values: { year: '2011' }, ids: {} })!
check('follows indentation and line breaks', tabAdded.includes('\r\n\t<year>2011</year>\r\n') && !/[^\r]\n/.test(tabAdded), JSON.stringify(tabAdded))

// Changed cast replaces the actor entries.
const recast = mergeNfo(existing, { kind: 'tv', values: { artists: 'Jenna Coleman' }, ids: {} })!
check('recast', recast.includes('<name>Jenna Coleman</name>') && !recast.includes('Matt Smith'), recast)

// Files that aren't Kodi/Jellyfin .nfo files for this kind are left alone.
check('scene nfo', mergeNfo('  RELEASE INFO\n  Ripped by <somebody>\n  ~~ enjoy ~~', { kind: 'tv', values: { title: 'x' }, ids: {} }) === undefined)
check('other root', mergeNfo('<tvshow><title>x</title></tvshow>', { kind: 'tv', values: { title: 'y' }, ids: {} }) === undefined)
check('two roots', mergeNfo('<episodedetails><title>a</title></episodedetails>\n<episodedetails><title>b</title></episodedetails>', { kind: 'tv', values: { title: 'y' }, ids: {} }) === undefined)
check('broken xml', mergeNfo('<movie><title>x</movie>', { kind: 'movie', values: { title: 'y' }, ids: {} }) === undefined)

// A one-line .nfo still gets the new tags.
const oneLine = mergeNfo('<movie><title>x</title></movie>', { kind: 'movie', values: { title: 'Spirited Away', year: '2001' }, ids: { tmdb: 129 } })!
check('one line', oneLine.includes('<title>Spirited Away</title>') && oneLine.includes('<year>2001</year>') && oneLine.includes('default="true">129<'), oneLine)

// A movie .nfo next to what is now matched as a special gets switched to an episode .nfo.
const movieNfo = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<movie>
  <title>05.5 Doctor Who: The Snowmen</title>
  <thumb>http://example/poster.jpg</thumb>
  <tagline>Old tagline</tagline>
  <uniqueid type="tmdb" default="true">1876596</uniqueid>
  <uniqueid type="imdb">tt2380513</uniqueid>
</movie>
`
const special = planNfo(movieNfo, {
  kind: 'tv',
  values: { title: 'The Snowmen', show: 'Doctor Who', season: '0', episode: '66' },
  ids: { tmdb: 1001, imdb: 'tt2380513' },
  placement: { season: 7, episode: 6 },
})
const sx = special.xml ?? ''
check('convert status', special.status === 'convert', special.status)
check('convert root', sx.includes('<episodedetails>') && sx.trim().endsWith('</episodedetails>') && !sx.includes('<movie'), sx)
check('convert drops movie tags and old ids', !sx.includes('tagline') && !sx.includes('1876596'), sx)
check('convert keeps thumb', sx.includes('<thumb>http://example/poster.jpg</thumb>'), sx)
check('convert title', sx.includes('<title>The Snowmen</title>'), sx)
check('convert placement', sx.includes('<airsbefore_season>7</airsbefore_season>') && sx.includes('<airsbefore_episode>6</airsbefore_episode>'), sx)
check('convert new default id', sx.includes('<uniqueid type="tmdb" default="true">1001</uniqueid>'), sx)

// Placement after a season, replacing an old placement, and removing it.
const after = planNfo(sx, { kind: 'tv', values: {}, ids: {}, placement: { season: 6 } }).xml ?? ''
check('placement replaced', after.includes('<airsafter_season>6</airsafter_season>') && !after.includes('airsbefore'), after)
const opens = planNfo(sx, { kind: 'tv', values: {}, ids: {}, placement: { season: 8, isSeasonStart: true } }).xml ?? ''
check('placement before a season', opens.includes('<airsbefore_season>8</airsbefore_season>') && !opens.includes('airsbefore_episode') && !opens.includes('airsafter'), opens)
const removed = planNfo(sx, { kind: 'tv', values: {}, ids: {}, placement: null }).xml ?? ''
check('placement removed', !removed.includes('airs') && !removed.includes('display'), removed)
// Kodi only reads the display tags, so every spot is written both ways.
check('kodi before episode', sx.includes('<displayseason>7</displayseason>') && sx.includes('<displayepisode>6</displayepisode>'), sx)
check('kodi after season', after.includes('<displayafterseason>6</displayafterseason>') && !after.includes('displayepisode') && !after.includes('displayseason'), after)
check('kodi before season', opens.includes('<displayseason>8</displayseason>') && !opens.includes('displayepisode') && !opens.includes('displayafter'), opens)

// A spot is read back the way it was written, from either set of tags.
const spots = [{ season: 6, episode: 11 }, { season: 8, isSeasonStart: true }, { season: 6 }]
for (const placement of spots) {
  const written = buildNfo({ kind: 'tv', values: { season: '0' }, ids: {}, placement })
  check('spot read back', JSON.stringify(nfoPlacementOf(written)) === JSON.stringify(placement), written)
  check('spot read from kodi tags', JSON.stringify(nfoPlacementOf(written.replace(/.*airs.*\n/g, ''))) === JSON.stringify(placement), written)
}
// Both an "after" and a "before" spot in one file.
const spotNfo = (tags: string) => `<episodedetails><title>x</title>${tags}</episodedetails>`
const both = spotNfo('<airsafter_season>3</airsafter_season><airsbefore_season>4</airsbefore_season><airsbefore_episode>6</airsbefore_episode>')
check('two spots found', JSON.stringify(nfoSpotConflictOf(both)) === '[{"season":3},{"season":4,"episode":6}]', JSON.stringify(nfoSpotConflictOf(both)))
check('first spot picked', JSON.stringify(nfoPlacementOf(both)) === '{"season":3}')
check('two kodi spots', !!nfoSpotConflictOf(spotNfo('<displayafterseason>3</displayafterseason><displayseason>5</displayseason>')))
check('jellyfin after season, one spot', nfoSpotConflictOf(spotNfo('<airsafter_season>3</airsafter_season><displayseason>3</displayseason>')) === undefined)
for (const placement of spots) check('own .nfo has one spot', nfoSpotConflictOf(buildNfo({ kind: 'tv', values: { season: '0' }, ids: {}, placement })) === undefined)
for (const placement of [{ season: 3 }, { season: 4, episode: 6 }]) {
  const fixed = planNfo(both, { kind: 'tv', values: {}, ids: {}, placement }).xml ?? ''
  check('only the picked spot is left', nfoSpotConflictOf(fixed) === undefined && JSON.stringify(nfoPlacementOf(fixed)) === JSON.stringify(placement), fixed)
}
const untouched = planNfo(both, { kind: 'tv', values: {}, ids: {} }).xml ?? ''
check('never saved with two spots', nfoSpotConflictOf(untouched) === undefined && JSON.stringify(nfoPlacementOf(untouched)) === '{"season":3}', untouched)
check('no spot', nfoPlacementOf('<episodedetails><title>x</title></episodedetails>') === undefined && nfoPlacementOf('just text') === undefined)

// Release date: aired for episodes, premiered for movies; replaced, removed or left alone on update.
const dated = buildNfo({ kind: 'tv', values: { title: 'x' }, ids: {}, date: '2011-11-22' })
check('aired', dated.includes('<aired>2011-11-22</aired>'), dated)
check('premiered', buildNfo({ kind: 'movie', values: { title: 'x' }, ids: {}, date: '2001-07-20' }).includes('<premiered>2001-07-20</premiered>'))
const redated = mergeNfo(dated, { kind: 'tv', values: {}, ids: {}, date: '2012-01-01' })!
check('aired replaced', redated.includes('<aired>2012-01-01</aired>') && !redated.includes('2011-11-22'), redated)
check('aired removed', !mergeNfo(dated, { kind: 'tv', values: {}, ids: null, date: null })!.includes('aired'))
check('aired left alone', mergeNfo(dated, { kind: 'tv', values: {}, ids: {} })!.includes('2011-11-22'))
const toMovie = planNfo(dated, { kind: 'movie', values: { title: 'x' }, ids: {}, date: '2001-07-20' }).xml ?? ''
check('convert swaps the date tag', toMovie.includes('<premiered>') && !toMovie.includes('<aired>'), toMovie)

// Neither player reads a producer tag: not written, and one already there is left alone.
check('no producer', !buildNfo({ kind: 'tv', values: { producers: 'Steven Moffat' }, ids: {} }).includes('Moffat'))
check('producer kept', mergeNfo('<movie><producer>A</producer></movie>', { kind: 'movie', values: { producers: 'B' }, ids: {} })!.includes('<producer>A</producer>'))
const kept = planNfo(sx, { kind: 'tv', values: {}, ids: {} }).xml ?? ''
check('placement left alone', kept.includes('<airsbefore_episode>6</airsbefore_episode>'), kept)
// Null IDs drop the old ones (they may belong to another episode); other tags stay.
const noIds = planNfo(sx, { kind: 'tv', values: { episode: '75' }, ids: null }).xml ?? ''
check('ids removed', !noIds.includes('uniqueid') && noIds.includes('<episode>75</episode>') && noIds.includes('airsbefore_episode'), noIds)
check('build with null ids', !buildNfo({ kind: 'tv', values: { title: 'P.S.' }, ids: null }).includes('uniqueid'))
check('plan new', planNfo(undefined, { kind: 'movie', values: { title: 'x' }, ids: {} }).status === 'new')
check('plan skip', planNfo('just text', { kind: 'movie', values: { title: 'x' }, ids: {} }).status === 'skip')

// The title Jellyfin shows from an existing .nfo, used to hide the "(1)" notice once it's fixed.
check('nfo title read', nfoTitleOf('<?xml version="1.0"?>\n<episodedetails>\n  <title>Day of the Dino Part 1</title>\n</episodedetails>') === 'Day of the Dino Part 1')
check('nfo title unescaped', nfoTitleOf('<episodedetails><title>Rock &amp; Roll (1)</title></episodedetails>') === 'Rock & Roll (1)')
check('nfo without title', nfoTitleOf('<episodedetails><plot>x</plot></episodedetails>') === undefined)
check('not an nfo', nfoTitleOf('<tvshow><title>Show</title></tvshow>') === undefined)

// Windows line breaks survive both removing and replacing tags, and extra ones from earlier versions are repaired.
const crlf = '<movie>\r\n  <title>A</title>\r\n  <year>1999</year>\r\n  <genre>X</genre>\r\n  <plot>p</plot>\r\n</movie>\r\n'
const crlfChange: Parameters<typeof planNfo>[1] = { kind: 'movie', values: { title: 'B', year: '', genre: 'Y; Z' }, ids: { tmdb: 5 } }
const crlfOut = planNfo(crlf, crlfChange).xml ?? ''
check('crlf kept', !!crlfOut && !/\r\r|[^\r]\n/.test(crlfOut) && !crlfOut.includes('<year>'), JSON.stringify(crlfOut))
check('crlf repaired', planNfo(crlf.replaceAll('\r\n', '\r\r\n'), crlfChange).xml === crlfOut)
check('numeric entities', nfoTitleOf('<movie><title>It&#39;s caf&#xE9;</title></movie>') === "It's café")

console.log(failed ? `${failed} failed` : 'nfo: all passed')
process.exit(failed ? 1 : 0)
