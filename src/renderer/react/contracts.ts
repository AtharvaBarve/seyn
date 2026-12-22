import type { Track } from './collection/TrackCollection';

export type Theme = 'dark' | 'oled' | 'light';
export type AppearanceStyle = 'seyn' | 'warm';

export type SettingsSnapshot = Readonly<{
  history: readonly Track[];
  theme: Theme;
  appearanceStyle: AppearanceStyle;
  volume: number;
  autoReplay: boolean;
  syncLyrics: boolean;
  musicFolder?: string;
  cacheInfo?: string;
}>;

export interface SettingsProps {
  artUrl: (track: Track) => string;
  fallbackArt: string;
  trackKey: (track: Track) => string;
  getSnapshot: () => SettingsSnapshot;
  subscribe: (listener: () => void) => () => void;
  actions: {
    setTheme: (theme: Theme) => void;
    setAppearanceStyle: (style: AppearanceStyle) => Promise<void>;
    setVolume: (volume: string) => void;
    setAutoReplay: (enabled: boolean) => void;
    setSyncLyrics: (enabled: boolean) => void;
    browseFolder: () => Promise<void>;
    clearCache: () => Promise<void>;
    removeHistorySong: (key: string) => Promise<boolean>;
    clearHistory: () => void;
  };
}
