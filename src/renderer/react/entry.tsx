import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PlaylistsView } from './PlaylistsView';
import type { PlaylistsProps } from './PlaylistsView';
import { SettingsView } from './SettingsView';
import type { SettingsProps } from './contracts';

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
