import { useSyncExternalStore } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { SettingsProps, Theme } from './contracts';

function SettingRow({ title, description, children }: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <label className="setting-row">
      <span><strong>{title}</strong><small>{description}</small></span>
      {children}
    </label>
  );
}

export function SettingsView({ subscribe, getSnapshot, actions }: SettingsProps) {
  const settings = useSyncExternalStore(subscribe, getSnapshot);
  return (
    <section className="view">
      <div className="view-heading"><div><h1 className="view-title">Settings</h1></div></div>
      <div className="settings-list">
        <p className="settings-group-title">Appearance</p>
        <SettingRow title="Theme" description="Dynamic accents derived from the current artwork.">
          <select className="setting-select" id="themeSelect" value={settings.theme}
            onChange={(event) => actions.setTheme(event.currentTarget.value as Theme)}>
            <option value="dark">Dynamic dark</option>
            <option value="oled">OLED black</option>
            <option value="light">Dynamic light</option>
          </select>
        </SettingRow>

        <p className="settings-group-title">Playback</p>
        <SettingRow title="Volume" description="Stored for the next session.">
          <input id="settingsVolume" type="range" min="0" max="1" step="0.01" value={settings.volume}
            style={{ '--progress': `${settings.volume * 100}%` } as CSSProperties}
            onChange={(event) => actions.setVolume(event.currentTarget.value)} />
        </SettingRow>
        <SettingRow title="Repeat current song" description="Keep the current track playing when it ends.">
          <input id="autoReplaySetting" type="checkbox" checked={settings.autoReplay}
            onChange={(event) => actions.setAutoReplay(event.currentTarget.checked)} />
        </SettingRow>

        <p className="settings-group-title">Lyrics</p>
        <SettingRow title="Lyrics synchronization" description="Highlight and follow synchronized lines when available.">
          <input id="syncLyricsSetting" type="checkbox" checked={settings.syncLyrics}
            onChange={(event) => actions.setSyncLyrics(event.currentTarget.checked)} />
        </SettingRow>

        <p className="settings-group-title">Local music</p>
        <div className="setting-row">
          <span><strong>Music folder</strong><small>{settings.musicFolder || 'No folder selected'}</small></span>
          <button className="round-action" data-browse-folder onClick={actions.browseFolder}>Choose folder</button>
        </div>

        <p className="settings-group-title">Storage and cache</p>
        <div className="setting-row">
          <span><strong>Cache</strong><small>{settings.cacheInfo || 'Cache information unavailable'}</small></span>
          <button className="round-action" data-clear-cache onClick={actions.clearCache}>Clear cache</button>
        </div>
        <div className="setting-row">
          <span><strong>History</strong><small>Remove your listening history.</small></span>
          <button className="round-action" data-clear-history onClick={actions.clearHistory}>Clear history</button>
        </div>

        <p className="settings-group-title">Application information</p>
        <div className="setting-row settings-about">
          <span><strong>Seyn</strong><small>Desktop music player · version 1.1.0</small></span>
        </div>
      </div>
    </section>
  );
}
