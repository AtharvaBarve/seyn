import { createRoot } from 'react-dom/client';
import { SettingsView } from './SettingsView';
import type { SettingsProps } from './contracts';

export function mountSettings(container: HTMLElement, { onFailure, ...props }: SettingsProps & {
  onFailure: (error: unknown) => void;
}) {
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
    root.render(<SettingsView {...props} />);
  } catch (error) {
    root.unmount();
    throw error;
  }
  return () => {
    mounted = false;
    root.unmount();
  };
}
