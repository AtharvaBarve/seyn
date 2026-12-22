import { createElement, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { AppearanceStyle, SettingsProps, Theme } from './contracts';

function SettingRow({ title, description, children }: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <label className="setting-row">
      <span><strong>{title}</strong>{description && <small>{description}</small>}</span>
      {children}
    </label>
  );
}

export function SettingsView({ subscribe, getSnapshot, trackKey, artUrl, fallbackArt, actions }: SettingsProps) {
  const settings = useSyncExternalStore(subscribe, getSnapshot);
  const [selectedKey, selectSong] = useState('');
  const [removing, setRemoving] = useState(false);
  const selected = settings.history.some(song => trackKey(song) === selectedKey) ? selectedKey : '';
  async function removeSong() {
    setRemoving(true);
    try {
      if (await actions.removeHistorySong(selected)) selectSong('');
    } finally {
      setRemoving(false);
    }
  }
  return (
    <section className="view">
      <div className="view-heading"><div><h1 className="view-title">Settings</h1></div></div>
      <div className="settings-list">
        <h2 className="settings-group-title">Appearance</h2>
        <SettingRow title="Style">
          <select className="setting-select" id="appearanceStyleSelect" value={settings.appearanceStyle}
            onChange={(event) => void actions.setAppearanceStyle(event.currentTarget.value as AppearanceStyle)}>
            <button type="button">{createElement('selectedcontent')}</button>
            <option value="seyn">Seyn</option>
            <option value="warm">Warm</option>
          </select>
        </SettingRow>
        <SettingRow title="Color mode" description="Dynamic accents derived from the current artwork.">
          <select className="setting-select" id="themeSelect" value={settings.theme}
            onChange={(event) => actions.setTheme(event.currentTarget.value as Theme)}>
            <button type="button">{createElement('selectedcontent')}</button>
            {([['dark', 'Dynamic dark'], ['oled', 'OLED black'], ['light', 'Dynamic light']] as const).map(([value, label]) =>
              <option key={value} value={value}>{label}</option>)}
          </select>
        </SettingRow>

        <h2 className="settings-group-title">Playback</h2>
        <SettingRow title="Volume" description="Stored for the next session.">
          <input id="settingsVolume" type="range" min="0" max="1" step="0.01" value={settings.volume}
            style={{ '--progress': `${settings.volume * 100}%` } as CSSProperties}
            onChange={(event) => actions.setVolume(event.currentTarget.value)} />
        </SettingRow>
        <SettingRow title="Repeat current song">
          <input id="autoReplaySetting" className="setting-switch" type="checkbox" role="switch" checked={settings.autoReplay}
            onChange={(event) => actions.setAutoReplay(event.currentTarget.checked)} />
        </SettingRow>

        <h2 className="settings-group-title">Lyrics</h2>
        <SettingRow title="Sync lyrics" description="Highlight and follow synchronized lines when available.">
          <input id="syncLyricsSetting" className="setting-switch" type="checkbox" role="switch" checked={settings.syncLyrics}
            onChange={(event) => actions.setSyncLyrics(event.currentTarget.checked)} />
        </SettingRow>

        <h2 className="settings-group-title">Local music</h2>
        <div className="setting-row">
          <span><strong>Music folder</strong><small>{settings.musicFolder || 'No folder selected'}</small></span>
          <button className="round-action" data-browse-folder onClick={actions.browseFolder}>Choose folder</button>
        </div>

        <h2 className="settings-group-title">Storage and cache</h2>
        <div className="setting-row">
          <span><strong>Cache</strong><small>{settings.cacheInfo || 'Cache information unavailable'}</small></span>
          <button className="round-action" data-clear-cache onClick={actions.clearCache}>Clear cache</button>
        </div>
        <div className="setting-row history-song-setting">
          <label htmlFor="historySong"><strong>Remove a song from history</strong></label>
          <select id="historySong" className="setting-select" value={selected}
            disabled={removing || !settings.history.length} onChange={event => selectSong(event.currentTarget.value)}>
            <button type="button">{createElement('selectedcontent')}</button>
            <option value="" disabled>{settings.history.length ? 'Choose a song…' : 'History is empty'}</option>
            {settings.history.map(song => <option key={trackKey(song)} value={trackKey(song)}>
              <img className="picker-cover" src={artUrl(song)} alt="" loading="lazy"
                onError={({ currentTarget }) => { if (currentTarget.src !== fallbackArt) currentTarget.src = fallbackArt; }} />
              <span className="picker-song-copy"><strong>{song.title || 'Untitled'}</strong>
                <small>{song.artist || song.author || 'Unknown artist'}</small></span>
            </option>)}
          </select>
          <button className="round-action" data-remove-history-song disabled={!selected || removing} onClick={removeSong}>Remove</button>
        </div>
        <div className="setting-row">
          <span><strong>History</strong><small>Remove listening history and reset song play counts.</small></span>
          <button className="round-action" data-clear-history onClick={actions.clearHistory}>Clear history</button>
        </div>

        <h2 className="settings-group-title">Application information</h2>
        <div className="setting-row settings-about">
          <span><strong>Seyn</strong><small>Desktop music player · version 2.0.0</small></span>
        </div>
      </div>
    </section>
  );
}
