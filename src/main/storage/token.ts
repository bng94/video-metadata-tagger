// Stores the TMDB Read Access Token, encrypted with the OS keychain
// (DPAPI on Windows, Keychain on macOS) through Electron's safeStorage.
// The file lives in the app's user data folder, never in the project.

import { safeStorage } from 'electron'
import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import type { TokenStatus } from '@/types'
import { dataPath } from '@main/config'

const file = () => dataPath('token')

// Decrypted once, then kept in memory for the session. Callers that arrive while it's
// still decrypting share the same promise, so none of them sees "no token" by mistake.
let pending: Promise<string | undefined> | undefined

export const saveToken = async (token: string): Promise<void> => {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new Error("This computer's secure storage isn't available, so the token can't be saved safely.")
  }
  await writeFile(file(), await safeStorage.encryptStringAsync(token))
  pending = Promise.resolve(token)
}

const decrypt = async (): Promise<string | undefined> => {
  if (!existsSync(file())) return undefined
  const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(await readFile(file()))
  // The OS rotated its key: store the token again under the new one.
  if (shouldReEncrypt) await writeFile(file(), await safeStorage.encryptStringAsync(result))
  return result
}

export const loadToken = (): Promise<string | undefined> => {
  // A failed decrypt isn't remembered, so the next call tries again.
  pending ??= decrypt().catch(() => {
    pending = undefined
    return undefined
  })
  return pending
}

export const clearToken = async (): Promise<void> => {
  await rm(file(), { force: true })
  pending = Promise.resolve(undefined)
}

export const tokenStatus = async (): Promise<TokenStatus> => {
  return { hasToken: (await loadToken()) !== undefined, isEncrypted: await safeStorage.isAsyncEncryptionAvailable() }
}
