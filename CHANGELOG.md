# Changelog

## 1.1.1

### New

- Keep an uncertain match with one click, which checks the file and clears its warning
- Dismiss "Not found on TMDB" for videos that aren't meant to have a match, until the next rescan

### Improved

- Change match, Search manually and Try again are now inside the warning they fix
- The warning about two spots in a `.nfo` has a button that opens the .nfo tab

## 1.1.0

### New

- Add, play or view, rename, replace and remove theme songs, theme videos and backdrop images, for a whole series or one season
- Preview backdrop images and theme videos inside the app
- Click a series to see all its folders, and scan the ones you haven't opened
- Pasted IMDb and TMDB links show the poster, title and description in Change match
- IMDb links that TMDB doesn't know now suggest the closest TMDB matches
- Movie versions, split movies and 3D tags keep their labels when renamed

### Fixed

- Trailers, extras and Blu-ray or DVD folders are no longer listed as movies or episodes
- Separate audio tracks and more artwork types now follow their video
- Themes added to a season now go in that season's folder
- Moving a whole season folder now takes its theme videos along
- The app no longer freezes when locked files are on a network drive that's off
- Errors and crashes show a message with a Reload button instead of a blank window
- Movie folders are no longer described as show folders

## 1.0.0

First release for Windows and macOS.

- Matches movies, TV episodes and anime with TMDB, with AniList as a fallback
- Renames files and moves them into the folders Jellyfin expects
- Fills in the title, year, cast and other details, and creates `.nfo` files
- Shows every change for review before anything is written
