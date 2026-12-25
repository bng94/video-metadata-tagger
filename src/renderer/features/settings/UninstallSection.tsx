// The two ways to uninstall, as a list. A click explains exactly what goes and asks once more,
// or says why this copy of the app can't be uninstalled from here.

import { useEffect, useState } from 'react'
import type { UninstallInfo } from '@/types'
import { errorText } from '@utils/errorText'

interface UninstallSectionProps {
  /** How many locks and saved matches there are to lose. */
  locks: number
  savedMatches: number
}

type Choice = 'keep' | 'all'

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

const UninstallSection = ({ locks, savedMatches }: UninstallSectionProps) => {
  const [info, setInfo] = useState<UninstallInfo>()
  useEffect(() => void window.api.uninstallInfo().then(setInfo), [])
  /** Which one was clicked, waiting for a second yes. */
  const [choice, setChoice] = useState<Choice>()
  const [isUninstalling, setIsUninstalling] = useState(false)
  const [error, setError] = useState<string>()

  const pick = (next: Choice) => {
    setError(undefined)
    setChoice(next)
  }
  const confirm = async () => {
    setIsUninstalling(true)
    setError(undefined)
    try {
      await window.api.uninstall(choice === 'all')
    } catch (err) {
      setIsUninstalling(false)
      setError(errorText(err))
    }
  }

  const options: { id: Choice; title: string; text: string; button: string; details: string }[] = [
    {
      id: 'keep',
      title: 'Uninstall the app',
      text: 'Keeps your token, locks and saved matches, ready for the next time you install it.',
      button: 'Uninstall…',
      details: 'The app closes and is removed. Your settings stay in',
    },
    {
      id: 'all',
      title: 'Uninstall and delete app data',
      text: `Also deletes your token, ${plural(locks, 'lock')}, ${plural(savedMatches, 'saved match', 'saved matches')} and the cache. This can't be undone.`,
      button: 'Uninstall and delete…',
      details: `The app closes and is removed, along with everything in`,
    },
  ]

  return (
    <>
      <p className="muted">Your videos and their .nfo files are never touched.</p>
      <ul className="setting-rows">
        {options.map((o) => (
          <li key={o.id}>
            <div className="setting-row">
              <div>
                <div className={o.id === 'all' ? 'setting-name text-bad' : 'setting-name'}>{o.title}</div>
                <p className="muted small">{o.text}</p>
              </div>
              {choice !== o.id && (
                <button type="button" className={o.id === 'all' ? 'btn danger' : 'btn'} disabled={!info || isUninstalling} onClick={() => pick(o.id)}>
                  {o.button}
                </button>
              )}
            </div>
            {choice === o.id && info && !info.canUninstall && (
              <div className="setting-notice" role="alert">
                <p className="small">{info.reason}</p>
                <button type="button" className="btn small" onClick={() => setChoice(undefined)}>
                  OK
                </button>
              </div>
            )}
            {choice === o.id && info?.canUninstall && (
              <div className="setting-notice bad" role="alert">
                <p className="small">
                  {o.details} <code>{info.dataFolder}</code>.
                  {o.id === 'all' && locks > 0 && ' To keep your locks, export them first from Locked files.'}
                </p>
                {error && <p className="text-bad small">{error}</p>}
                <div className="dialog-actions">
                  <button type="button" className="btn" disabled={isUninstalling} onClick={() => setChoice(undefined)}>
                    Cancel
                  </button>
                  <button type="button" className="btn primary danger-fill" disabled={isUninstalling} onClick={() => void confirm()}>
                    {isUninstalling ? 'Closing…' : o.id === 'all' ? 'Uninstall and delete' : 'Uninstall'}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

export default UninstallSection
