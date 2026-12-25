// Settings > Defaults: what every folder and file starts with. Nothing here is saved until the
// save bar's Save changes, which SettingsDialog shows once something differs.

import { defaultChanges, FIRST_DEFAULTS, SHOW_MODES, showModeOf, showPatternOf, type Defaults, type ShowMode } from '@shared/defaults'
import { PATTERN_PRESETS, PATTERN_TOKENS } from '@shared/naming'
import PatternField from '@features/folder-panel/PatternField'
import Segmented from '@components/ui/Segmented'
import SettingRow from '@components/ui/SettingRow'
import DefaultsPreview from './DefaultsPreview'

interface DefaultsSectionProps {
  value: Defaults
  onChange: (next: Defaults) => void
}

const SHOW_DETAIL: Record<ShowMode, string> = {
  name: 'Just the show name.',
  year: 'Adds the year it first aired.',
  id: 'Adds the TMDB ID, so Jellyfin finds the exact show.',
  both: 'Adds the year and the TMDB ID, so Jellyfin finds the exact show.',
}

const DefaultsSection = ({ value, onChange }: DefaultsSectionProps) => {
  const set = (change: Partial<Defaults>) => onChange({ ...value, ...change })
  const isAsItCame = !defaultChanges(FIRST_DEFAULTS, value).length

  return (
    <>
      <p className="muted">What the next folder or files you choose start with. You can still change any of it folder by folder.</p>
      <DefaultsPreview value={value} />

      <h3 className="defaults-group">Folders</h3>
      <p className="setting-detail">Folders you already have keep their names.</p>
      <div className="panel-rows">
        <SettingRow
          name="Videos in the wrong folder"
          detail={value.isMoving ? 'They are set to move to their Jellyfin folder. Nothing moves until you apply.' : 'They stay where they are. You can still pick Move for a folder.'}
          control={
            <Segmented
              label="Videos in the wrong folder"
              value={value.isMoving ? 'move' : 'stay'}
              onChange={(id) => set({ isMoving: id === 'move' })}
              options={[
                { id: 'stay', label: 'Leave them' },
                { id: 'move', label: 'Move them' },
              ]}
            />
          }
        />
        <SettingRow
          name="Show folder name"
          detail={SHOW_DETAIL[showModeOf(value.showPattern)]}
          control={<Segmented label="Show folder name" value={showModeOf(value.showPattern)} onChange={(mode) => set({ showPattern: showPatternOf(mode) })} options={SHOW_MODES} />}
        />
        <SettingRow
          name="Season folder name"
          detail={value.hasSeasonTitle ? "Adds the season's own title from TMDB, if it has one." : 'Just the season number.'}
          control={
            <Segmented
              label="Season folder name"
              value={value.hasSeasonTitle ? 'title' : 'number'}
              onChange={(id) => set({ hasSeasonTitle: id === 'title' })}
              options={[
                { id: 'number', label: 'Number' },
                { id: 'title', label: 'Number + title' },
              ]}
            />
          }
        />
        <SettingRow
          name="Specials"
          detail={
            value.isLeavingSpecials
              ? 'Specials stay where they are, and you decide for each series, season or file. You still get a blue tip you can dismiss.'
              : "Specials go in each show's Season 00 folder. Ones kept elsewhere get a yellow tip."
          }
          control={
            <Segmented
              label="Specials"
              value={value.isLeavingSpecials ? 'leave' : 'season00'}
              onChange={(id) => set({ isLeavingSpecials: id === 'leave' })}
              options={[
                { id: 'season00', label: 'Season 00' },
                { id: 'leave', label: 'Let me decide' },
              ]}
            />
          }
        />
      </div>

      <h3 className="defaults-group">Files</h3>
      <div className="panel-rows">
        <SettingRow
          name="Filenames"
          detail={!value.isRenaming ? 'Files keep the name they have.' : value.pattern.trim() ? 'Renames with your pattern.' : 'Renames to "Show (Year) - S01E01", or keeps the style a file already has. Type a pattern to use that instead.'}
          control={
            <Segmented
              label="Filenames"
              value={value.isRenaming ? 'rename' : 'keep'}
              onChange={(id) => set({ isRenaming: id === 'rename' })}
              options={[
                { id: 'keep', label: 'Keep' },
                { id: 'rename', label: 'Rename' },
              ]}
            />
          }
        >
          {value.isRenaming && (
            <div>
              <PatternField value={value.pattern} onChange={(pattern) => set({ pattern })} tokens={PATTERN_TOKENS} label="Default filename pattern" placeholder="Automatic" />
              <div className="pattern-tools">
                <select className="small-select" aria-label="Ready-made patterns" value="" onChange={(e) => e.target.value && set({ pattern: e.target.value })}>
                  <option value="">Ready-made patterns…</option>
                  {PATTERN_PRESETS.map((p) => (
                    <option key={p.label} value={p.pattern}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </SettingRow>
        <SettingRow
          name=".nfo file"
          detail="Read by Jellyfin and Kodi. Only for videos that don't have one yet."
          control={
            <Segmented
              label=".nfo file"
              value={value.hasNfo ? 'write' : 'skip'}
              onChange={(id) => set({ hasNfo: id === 'write' })}
              options={[
                { id: 'skip', label: "Don't write" },
                { id: 'write', label: 'Write' },
              ]}
            />
          }
        />
        <SettingRow
          name="Reset to defaults"
          detail={isAsItCame ? 'Everything on this page is how the app came.' : 'Puts this page back to how the app came. Takes effect when you save.'}
          control={
            <button type="button" className="btn small" disabled={isAsItCame} onClick={() => onChange(FIRST_DEFAULTS)}>
              Reset to defaults
            </button>
          }
        />
      </div>
    </>
  )
}

export default DefaultsSection
