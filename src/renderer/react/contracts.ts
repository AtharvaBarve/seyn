export type Theme = 'dark' | 'oled' | 'light';

export type SettingsSnapshot = Readonly<{
  theme: Theme;
  volume: number;
  autoReplay: boolean;
  syncLyrics: boolean;
  musicFolder?: string;
  cacheInfo?: string;
}>;

export interface SettingsProps {
  getSnapshot: () => SettingsSnapshot;
  subscribe: (listener: () => void) => () => void;
  actions: {
    setTheme: (theme: Theme) => void;
    setVolume: (volume: string) => void;
    setAutoReplay: (enabled: boolean) => void;
    setSyncLyrics: (enabled: boolean) => void;
    browseFolder: () => Promise<void>;
    clearCache: () => Promise<void>;
    clearHistory: () => void;
  };
}
