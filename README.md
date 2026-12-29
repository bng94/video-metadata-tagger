# Video Metadata Tagger

A desktop app for Windows and macOS that renames movie and TV episode files, fills in their details from [TMDB](https://www.themoviedb.org), and sorts them into the folders Jellyfin expects.

My video files rarely have the names Jellyfin expects. Some are also named after IMDb, but Jellyfin uses TMDB. I made this app to match each file on TMDB, then name it and place it where Jellyfin can find the right movie or show.

![The main window, with an episode selected and its current and new filename](docs/screenshots/main-window.png)

*Each file shows its match, its new name and the folder it moves to.*

## Features

- Reads the title, year, season and episode from the filename and its folders
- Renames files using a preset or your own pattern
- Writes the title, year, cast, directors, genre and more into the video file
- Creates or updates Jellyfin/Kodi `.nfo` files
- Moves files into show and season folders, along with their subtitles and artwork
- Shows every change for review before anything is written
- Locks finished files so the app won't change them again
- Falls back to [AniList](https://anilist.co) for anime titles

## Installation

Download the latest version from the [Releases](https://github.com/bng94/video-metadata-tagger/releases) page.

- **Windows**: run the Setup `.exe`, or use the Portable `.exe` without installing.
- **macOS**: open the `.dmg` and drag the app to Applications.

### TMDB token

The app needs a free TMDB token to look things up.

1. Create an account at [themoviedb.org](https://www.themoviedb.org/signup) and verify your email.
2. Go to [Settings > API](https://www.themoviedb.org/settings/api) and request an API key for personal use.
3. Copy the **API Read Access Token**, the long one that starts with `eyJ`. The shorter API Key won't work.
4. Paste it into the app when it first opens.

The token is stored encrypted on your computer. You can change or remove it in **Settings > TMDB access**.

## Usage

1. Click **Choose folder** or **Choose files**.
2. Look over the matches in the file list. Only files the app is sure about start checked.

   | Status | Meaning |
   | --- | --- |
   | Matched | Found on TMDB, with changes left to apply |
   | Done | Found on TMDB, with nothing left to change. The name, details and folder are all set up for Jellyfin |
   | Check match, Check episode | Probably right, but confirm it before you check the file |
   | Wrong folder | Belongs in a different folder from the videos around it |
   | Check .nfo | A special's `.nfo` lists it in two spots. Pick one on its **.nfo** tab. The app also catches this if Jellyfin or you add the second one while it's open |
   | No match | Nothing found. Use **Change match** to search |

   A short reason appears under the filename, and the file's panel explains it in full. **Needs review** lists only the files with a problem, and the count of checked files stays the same on both tabs.

3. Click a file to edit its name and details, or a folder to change every checked file in it.
4. Click **Review and apply**, look over the changes, then apply them. **All** has one line per file, and the other tabs show the old and new names, details, `.nfo` files and folders.

Nothing is written to your files until you apply.

![The Review changes dialog, listing old and new filenames, details and folders](docs/screenshots/review-changes.png)

*Every change is listed before you apply it.*

### Fixing a match

Click **Change match** and search by name, or paste a link or ID:

| Search | Finds |
| --- | --- |
| `avatar the last airbender 2005` | The show from that year |
| `avatar the last airbender 2005 s02e05` | One episode by number |
| `avatar the last airbender special escape from the spirit world` | A special by title |
| `https://www.themoviedb.org/tv/246` | A TMDB link |
| `tt0417299`, `tmdb:246`, `tvdb:74852` | An IMDb, TMDB or TVDB ID |

The new match applies to that file. Check **Use the show I pick for all** to include the other files with the same name, and **Remember this** to use it again on later scans.

Some series are listed on TMDB as a season of a bigger show. Power Rangers Mystic Force is season 14 of Power Rangers (1993), for example. Search for the bigger show, then enter the season in **Put them all in season**. Or paste the series' IMDb link: when TMDB has no link to it, the app finds its title on Wikidata, searches TMDB for that title, and lists a season with the same name first. Check the result before you pick it.

![The Change match dialog, with an IMDb link and the closest TMDB results](docs/screenshots/change-match.png)

*An IMDb link for Mystic Force finds season 14 of Power Rangers (1993).*

### File settings

- **Filename**: type a name, or pick a style or pattern.
- **Folder**: where the file is and where it belongs. Pick **Move** or **Don't move** for just this file. A yellow tip recommends a move, a blue one is optional, and **Dismiss** hides it. Dismissing a yellow tip also keeps the file where it is.
- **Details**: the current and new value of each field. Uncheck a field to leave it alone. A checked field left empty is cleared.
- **.nfo**: turn it on to save a `.nfo` next to the video, and see what changes in it. **Change number** gives the video another season and episode. For specials (season 0), you can also set where they appear between regular episodes.

A setting made on a file wins over its folder's setting.

### Folder settings

These apply to the checked files in the folder and its subfolders.

- **Match**: change the match for the whole folder.
- **Move videos**: move the videos into the Jellyfin layout, or leave them where they are.
- **Specials**: shown when specials are kept outside `Season 00`. Leave them with their season, or place them in `Season 00`.
- **Library**, **Show folder**, **Season folder**: where the folders go and how they're named.
- **Theme songs**, **Theme videos**, **Backdrop images**: play or view, add, rename, replace or remove this folder's own. Images and videos open in a preview with those buttons. Pick a ready-made name such as `theme-op` or `S2Intro`, or type one. The app saves each file where Jellyfin looks for that name. The app asks before it marks a file for deletion, and nothing is deleted until you apply. On network drives it's deleted for good, because they have no Recycle Bin.
- **Filenames**: keep the current names, or rename with a pattern.
- **Fields to write**: none, all, or the ones you pick.
- **.nfo file**: write one for every checked file, or none.

The top of the panel counts what applying would change. Under it, files that need review are grouped by problem.

If a folder has both theme songs and theme videos, Jellyfin plays the videos. Theme videos are saved in a folder called `backdrops`, which is where Jellyfin looks for them.

Click a series above its seasons to see every folder it has, rename the season folders, and set the themes and backdrops of the whole show. Folders you haven't opened are only listed by name. Click **Scan…** to add one to the list.

![The series panel, with season folders, theme songs, theme videos and backdrop images](docs/screenshots/series-settings.png)

*The folders, themes and backdrops of a series.*

### Defaults

**Settings > Defaults** sets what every folder or file you choose starts with: whether to move, how new show and season folders are named, where specials go, filenames, and `.nfo` files. An example at the top shows what each choice does. Click **Save changes** to keep them. **Reset to defaults** restores the app's original settings. A folder that's already open keeps what it started with, and you can change anything in it.

### Filename patterns

For example:

```
{series} ({year}) - S{season:00}E{episode:00} - {title}
Avatar - The Last Airbender (2005) - S01E01 - The Boy in the Iceberg.mp4
```

Click a token in the app to add it. `:00` pads a number with zeros.

## Folder layout

With **Move videos** on, files are placed the way Jellyfin's guides for [shows](https://jellyfin.org/docs/general/server/media/shows/) and [movies](https://jellyfin.org/docs/general/server/media/movies/) describe:

```
TV Shows/
  Avatar - The Last Airbender (2005) [tmdbid-246]/
    Season 00/
      Avatar - The Last Airbender (2005) - S00E07.mp4
    Season 2/
      Avatar - The Last Airbender (2005) - S02E05.mp4
Movies/
  Spirited Away (2001) [tmdbid-129]/
    Spirited Away (2001).mkv
```

- Specials go in `Season 00`. With **Settings > Defaults > Specials** on **Let me decide**, they stay with the season they're kept in, and move with that folder.
- Show and season folders that already exist are reused.
- Files with the same name as the video (subtitles, `.nfo`, thumbnails) move with it.
- Existing files are never overwritten. That video is skipped instead.
- Files can only move within the same drive or network share.

### Movie versions, parts and extras

- **Versions** such as `- 1080p` or `- Directors Cut` keep their label. With several in one movie folder, each name starts with the folder's exact name, which Jellyfin needs to group them.
- **Parts** such as `cd1` and `part2`, and **3D tags** such as `3D HSBS`, stay in the name.
- **Subtitles, audio tracks and artwork** named after a video are renamed and moved with it.
- **Trailers, samples and extras**, for shows too, aren't listed. They stay in their folder and go with it when the whole folder moves.
- **Blu-ray and DVD folders** (`BDMV`, `VIDEO_TS`) aren't listed, because their files only play with their original names.

## Supported formats

| Format | What gets written |
| --- | --- |
| MP4, M4V | All fields |
| MKV, WebM | All except Contributing artists and Season |
| WMV | All except Comments and Contributing artists |
| AVI, MOV | Title, Comments, Contributing artists, Year, Genre |
| MPG, MPEG, TS, M2TS, MTS, VOB, FLV, 3GP, OGV, DIVX, RMVB | Rename and move only |

Fields a format can't hold can still go in the `.nfo`. Windows Explorer doesn't show tags in MOV files.

Video and audio are copied, not re-encoded. The app writes to a temporary copy and checks it before replacing the original, so you need free space for your largest file.

## App data

Your token, locks, saved matches and a log of every change (`history.log`) are kept in:

- **Windows**: `%APPDATA%\Video Metadata Tagger`
- **macOS**: `~/Library/Application Support/Video Metadata Tagger`

To uninstall, use **Settings > Uninstall** and choose whether to keep this folder. Your videos and `.nfo` files are not touched.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "TMDB rejected that token" | Use the API Read Access Token, not the API Key. |
| A show, movie or anime isn't found | Click **Change match** and search its English title. |
| A file is in use, or the drive can't be reached | Close the player or Explorer's preview pane, or reconnect the drive, then click **Try again**. It only redoes what's missing. |
| Windows still shows the old details | Press F5 in the folder. |
| Jellyfin still shows "(1)" in a two-part episode's title | Turn on `.nfo` for it, apply, then refresh the show in Jellyfin. |

## Development

Requires [Node.js](https://nodejs.org) 22.12 or later.

```powershell
git clone https://github.com/bng94/video-metadata-tagger.git
cd video-metadata-tagger
npm install
npm run dev
```

| Command | Description |
| --- | --- |
| `npm run dev` | Start the app with live reload. It closes and reopens by itself when background code changes, so don't apply changes to real videos in it |
| `npm run typecheck` | Check types |
| `npm test` | Run the tests in `scripts/` |
| `npm run dist:win` | Build the Windows installer and portable app into `dist/` |
| `npm run dist:mac` | Build the macOS `.dmg` (run it on a Mac) |

Built with Electron, React, TypeScript and FFmpeg.

```
src/
  main/       Electron main process: files, TMDB lookups, saved data
  preload/    Bridge between the main process and the window
  renderer/   React UI
  shared/     Filename parsing, naming, .nfo and folder logic
  types/      Type definitions
scripts/      Tests
```

## Credits

This product uses the TMDB API but is not endorsed or certified by TMDB. Anime titles are looked up with the [AniList](https://anilist.co) API. Titles of IMDb IDs that TMDB doesn't know come from [Wikidata](https://www.wikidata.org), and their descriptions and pictures from [Wikipedia](https://en.wikipedia.org). This app is not affiliated with Jellyfin.

## License

[MIT](LICENSE) © 2026 Brandon Ng. FFmpeg, which comes with the app, is licensed under the GPL, version 3 or later.
