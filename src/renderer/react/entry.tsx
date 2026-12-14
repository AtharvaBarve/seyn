import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PlaylistsView } from './PlaylistsView';
import type { PlaylistsProps } from './PlaylistsView';
import { SettingsView } from './SettingsView';
import type { SettingsProps } from './contracts';
import { TrackCollectionView } from './TrackCollectionView';
import type { TrackCollectionViewProps } from './TrackCollectionView';
import { SearchView } from './SearchView';
import type { SearchViewProps } from './SearchView';
import { HomeView } from './HomeView';
import type { HomeViewProps } from './HomeView';
import { LyricsPanel } from './LyricsPanel';
import type { LyricsPanelProps } from './LyricsPanel';
import { QueuePanel } from './QueuePanel';
import type { QueuePanelProps } from './QueuePanel';
import { CompactPlayer, NowPlaying } from './PlayerViews';
import type { CompactPlayerProps, NowPlayingProps } from './PlayerViews';

type FailureHandler = { onFailure: (error: unknown) => void };

function mountView(container: HTMLElement, view: ReactElement, onFailure: FailureHandler['onFailure']) {
  let mounted = true;
  const root = createRoot(container, {
    onUncaughtError(error) {
      // Let React finish its failed commit before the shell unmounts the view.
      queueMicrotask(() => {
        if (mounted) onFailure(error);
      });
    },
  });
  try {
    root.render(view);
  } catch (error) {
    root.unmount();
    throw error;
  }
  return () => {
    mounted = false;
    root.unmount();
  };
}

export function mountSettings(container: HTMLElement, { onFailure, ...props }: SettingsProps & FailureHandler) {
  return mountView(container, <SettingsView {...props} />, onFailure);
}

export function mountPlaylists(container: HTMLElement, { onFailure, ...props }: PlaylistsProps & FailureHandler) {
  return mountView(container, <PlaylistsView {...props} />, onFailure);
}

export function mountTrackCollection(container: HTMLElement, { onFailure, ...props }: TrackCollectionViewProps & FailureHandler) {
  return mountView(container, <TrackCollectionView {...props} />, onFailure);
}

export function mountSearch(container: HTMLElement, { onFailure, ...props }: SearchViewProps & FailureHandler) {
  return mountView(container, <SearchView {...props} />, onFailure);
}

export function mountHome(container: HTMLElement, { onFailure, ...props }: HomeViewProps & FailureHandler) {
  return mountView(container, <HomeView {...props} />, onFailure);
}

export function mountLyrics(container: HTMLElement, { onFailure, ...props }: LyricsPanelProps & FailureHandler) {
  return mountView(container, <LyricsPanel {...props} />, onFailure);
}

export function mountQueue(container: HTMLElement, { onFailure, ...props }: QueuePanelProps & FailureHandler) {
  return mountView(container, <QueuePanel {...props} />, onFailure);
}

export function mountCompactPlayer(container: HTMLElement, { onFailure, ...props }: CompactPlayerProps & FailureHandler) {
  return mountView(container, <CompactPlayer {...props} />, onFailure);
}

export function mountNowPlaying(container: HTMLElement, { onFailure, ...props }: NowPlayingProps & FailureHandler) {
  return mountView(container, <NowPlaying {...props} />, onFailure);
}
