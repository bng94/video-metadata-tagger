// Removes the app from inside Settings. Two choices: remove the program and keep the data folder
// (token, locks, saved matches, cache), so a reinstall picks up where it left off, or remove both.
// The removing happens after the app quits, because Windows can't delete a running .exe.

import { app, shell } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { UninstallInfo } from '@/types'

type Install =
  | { kind: 'installer'; uninstaller: string }
  | { kind: 'portable'; exe: string }
  | { kind: 'mac'; bundle: string }
  | { kind: 'none'; reason: string }

/** How this copy of the app got here, which decides how it is removed. */
const findInstall = (): Install => {
  if (!app.isPackaged) return { kind: 'none', reason: "This is the development version, so there's nothing to uninstall. Open the installed app and uninstall it from there." }
  if (process.platform === 'win32') {
    // Set by electron-builder's portable launcher: the .exe the user double-clicked.
    const portable = process.env.PORTABLE_EXECUTABLE_FILE
    if (portable) return { kind: 'portable', exe: portable }
    const uninstaller = join(dirname(process.execPath), `Uninstall ${app.getName()}.exe`)
    if (existsSync(uninstaller)) return { kind: 'installer', uninstaller }
    return { kind: 'none', reason: 'No uninstaller was found next to the app.' }
  }
  if (process.platform === 'darwin') {
    // .../Video Metadata Tagger.app/Contents/MacOS/Video Metadata Tagger
    const bundle = dirname(dirname(dirname(process.execPath)))
    if (bundle.endsWith('.app')) return { kind: 'mac', bundle }
  }
  return { kind: 'none', reason: 'Remove the app the way you installed it.' }
}

export const uninstallInfo = (): UninstallInfo => {
  const install = findInstall()
  return {
    canUninstall: install.kind !== 'none',
    reason: install.kind === 'none' ? install.reason : undefined,
    dataFolder: app.getPath('userData'),
  }
}

/** PowerShell string literal: single quotes, with any inside doubled. */
const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`

/**
 * Runs a PowerShell script hidden, in a process that keeps going after the app quits. A plain
 * detached child isn't enough: the portable launcher closes every process the app started when it
 * exits. A process started through WMI belongs to Windows, not to the app, so it survives. Resolves
 * once that process has been created, so the app can quit safely.
 */
const runDetachedPowerShell = (script: string) =>
  new Promise<void>((resolve, reject) => {
    // Base64 of UTF-16, which PowerShell's -EncodedCommand takes, so the script needs no quoting.
    const encoded = Buffer.from(script, 'utf16le').toString('base64')
    const commandLine = `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${encoded}`
    const starter = `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${commandLine}' }; exit $r.ReturnValue`
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', starter], { stdio: 'ignore', windowsHide: true })
      .on('error', reject)
      .on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Windows didn't start the uninstall (code ${code}).`))))
  })

/** Starts the removal, then quits. Throws if this copy can't be removed from here. */
export const uninstall = async (shouldDeleteData: boolean): Promise<void> => {
  const install = findInstall()
  const dataFolder = app.getPath('userData')

  switch (install.kind) {
    case 'none':
      throw new Error(install.reason)

    case 'installer': {
      // The installer's own uninstaller: /S skips its wizard (we already asked) and closes this app,
      // --delete-app-data also removes %APPDATA%\Video Metadata Tagger. Start-Process asks Windows
      // for admin rights if the app was installed for all users.
      const args = shouldDeleteData ? "'/S','--delete-app-data'" : "'/S'"
      await runDetachedPowerShell(`Start-Process -FilePath ${psQuote(install.uninstaller)} -ArgumentList ${args}`)
      break
    }

    case 'portable': {
      // Nothing was installed: delete the .exe (and the data) once this app has closed, retrying while it is still in use.
      const targets = [install.exe, ...(shouldDeleteData ? [dataFolder] : [])].map(psQuote).join(',')
      await runDetachedPowerShell(
        `foreach ($i in 1..30) { Start-Sleep -Seconds 1; ` +
          `$left = @(${targets}) | Where-Object { Test-Path -LiteralPath $_ }; ` +
          `if (-not $left) { break }; ` +
          `$left | ForEach-Object { Remove-Item -LiteralPath $_ -Recurse -Force -ErrorAction SilentlyContinue } }`,
      )
      break
    }

    case 'mac': {
      // A running app can be moved to the Trash on a Mac, so the user can still put it back.
      await shell.trashItem(install.bundle)
      if (shouldDeleteData) {
        spawn('/bin/sh', ['-c', `sleep 2; rm -rf "$0"`, dataFolder], { detached: true, stdio: 'ignore' }).unref()
      }
      break
    }
  }

  app.quit()
}
