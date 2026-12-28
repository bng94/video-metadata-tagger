// What this computer calls things.

const isMac = /mac/i.test(navigator.platform)

export const FILE_MANAGER = isMac ? 'Finder' : /win/i.test(navigator.platform) ? 'File Explorer' : 'the file manager'

export const TRASH_NAME = isMac ? 'Trash' : 'Recycle Bin'
