import { Component, memo, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { PlaylistsView } from './PlaylistsView';
import { SettingsView } from './SettingsView';
import { TrackCollectionView } from './TrackCollectionView';
import { SearchView } from './SearchView';
import { HomeView } from './HomeView';
import { LyricsPanel } from './LyricsPanel';
import { QueuePanel } from './QueuePanel';
import { CompactPlayer, NowPlaying } from './PlayerViews';
import { collectionIcon } from './collection/TrackCollection';
import { DialogView, type Dialog } from './Dialogs';
import { Starfield } from './particles/Starfield';

class Boundary extends Component<{ children: ReactNode; label: string; dismiss?: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="empty" role="alert"><div>
      <p>Could not display {this.props.label}.</p>
      <button data-retry-view onClick={() => this.setState({ failed: false })}>Try again</button>
      {this.props.dismiss && <button onClick={this.props.dismiss}>Close</button>}
    </div></div>;
  }
}

const destinations = {
  home: ['Home', 'home'], search: ['Search', 'search'], library: ['Library', 'library'],
  playlists: ['Playlists', 'playlist'], likes: ['Likes', 'heart'], history: ['History', 'history'], settings: ['Settings', 'settings'],
} as const;
type Destination = keyof typeof destinations;
type Route = Destination | 'now';
type Panel = 'queue' | 'lyrics';
type Shell = {
  currentView: Route; previousView: Destination; likeCount: number; panelOpen: boolean;
  storageError?: string; panel: Panel; compact: boolean; query: string; dialog: Dialog | null;
};
type WindowBridge = {
  state: () => Promise<boolean>;
  onMaximized: (listener: (maximized: boolean) => void) => () => void;
  close: () => Promise<void>; minimize: () => Promise<void>; toggleMaximize: () => Promise<void>;
};
interface UI {
  shell: { subscribe: (listener: () => void) => () => void; getSnapshot: () => Shell };
  bridge?: WindowBridge;
  icons: Record<string, string>;
  home: ComponentProps<typeof HomeView>;
  search: ComponentProps<typeof SearchView>;
  settings: ComponentProps<typeof SettingsView>;
  playlists: ComponentProps<typeof PlaylistsView>;
  library: ComponentProps<typeof TrackCollectionView>;
  likes: ComponentProps<typeof TrackCollectionView>;
  history: ComponentProps<typeof TrackCollectionView>;
  now: ComponentProps<typeof NowPlaying>;
  player: ComponentProps<typeof CompactPlayer>;
  lyrics: ComponentProps<typeof LyricsPanel>;
  queue: ComponentProps<typeof QueuePanel>;
  navigate: (route: Destination) => void;
  setPanel: (panel: Panel) => void;
  closePanel: () => void;
  dismiss: () => void;
  searchInput: (query: string) => void;
  submit: () => void;
  dismissStorageError: () => void;
  routeReady: () => void;
}

function WindowControls({ bridge }: { bridge: WindowBridge }) {
  const [maximized, setMaximized] = useState<boolean>();
  useEffect(() => {
    const update = (value: boolean) => { if (typeof value === 'boolean') setMaximized(value); };
    const unsubscribe = bridge.onMaximized(update);
    bridge.state().then(update).catch(() => {});
    return unsubscribe;
  }, [bridge]);
  const button = (action: 'close' | 'minimize' | 'toggleMaximize', label: string, glyph: ReactNode) =>
    <button type="button" data-window={action} title={label} aria-label={label} onClick={() => bridge[action]().catch(() => {})}>
      <span aria-hidden="true">{glyph}</span>
    </button>;
  return <div className="window-titlebar" hidden={maximized === undefined}>
    <div className="window-controls" role="group" aria-label="Window controls">
      {button('close', 'Close window', '×')}
      {button('minimize', 'Minimize window', '−')}
      {button('toggleMaximize', maximized ? 'Restore window' : 'Maximize window', maximized ? (
        <svg className="restore-icon" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4"
          strokeLinecap="round" strokeLinejoin="round">
          <path d="M4.5 2h5.5v5.5M2 4.5h5.5V10H2z" />
        </svg>
      ) : '+')}
    </div>
  </div>;
}

// Keep each region subscribed to its own snapshot, independent of shell updates.
const Region = memo(function Region({ ui, name }: { ui: UI; name: Route | Panel | 'player' }) {
  switch (name) {
    case 'home': return <HomeView {...ui.home} />;
    case 'search': return <SearchView {...ui.search} />;
    case 'settings': return <SettingsView {...ui.settings} />;
    case 'playlists': return <PlaylistsView {...ui.playlists} />;
    case 'now': return <NowPlaying {...ui.now} />;
    case 'player': return <CompactPlayer {...ui.player} />;
    case 'lyrics': return <LyricsPanel {...ui.lyrics} />;
    case 'queue': return <QueuePanel {...ui.queue} />;
    default: return <TrackCollectionView {...ui[name]} />;
  }
});

function App({ ui }: { ui: UI }) {
  const shell = useSyncExternalStore(ui.shell.subscribe, ui.shell.getSnapshot);
  const { currentView, panel, panelOpen, dialog } = shell;
  const active = currentView === 'now' ? shell.previousView : currentView;
  useLayoutEffect(() => {
    document.body.classList.toggle('expanded-player', currentView === 'now');
    ui.routeReady();
  }, [ui, currentView]);
  const icon = (name: string) => <span data-icon={name}>{collectionIcon(ui.icons[name])}</span>;
  const nav = (route: Destination) => {
    const [label, symbol] = destinations[route];
    return <button data-route={route} title={label} aria-label={label} onClick={() => ui.navigate(route)}
      className={`nav-item${route === 'settings' ? ' settings-link' : ''}${route === active ? ' active' : ''}`}>
      {icon(symbol)}{label}{route === 'likes' && <em id="likeCount">{shell.likeCount}</em>}
    </button>;
  };
  const region = (name: Route | Panel | 'player') =>
    <Boundary key={name} label={name}><Region ui={ui} name={name} /></Boundary>;
  return <>
    {shell.storageError && <div className="storage-notice">
      <span role="alert">{shell.storageError}</span>
      <button onClick={ui.dismissStorageError}>Dismiss</button>
    </div>}
    {ui.bridge && <WindowControls bridge={ui.bridge} />}
    {currentView === 'now' && <Starfield />}
    <div className={panelOpen ? 'app-shell' : 'app-shell panel-collapsed'}>
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /></span><span>Seyn</span></div>
        <nav className="nav-group">{nav('home')}{nav('search')}{nav('library')}</nav>
        <div className="nav-divider" />
        <nav className="nav-group">{nav('playlists')}{nav('likes')}{nav('history')}</nav>
        {nav('settings')}
      </aside>
      <main className="workspace" inert={shell.compact && panelOpen}>
        <header className="topbar">
          <div className="search-field">{icon('search')}
            <input id="globalSearch" type="search" spellCheck={false} autoComplete="off" placeholder="Search music, artists, videos…"
              aria-label="Search music" value={shell.query} onInput={e => ui.searchInput(e.currentTarget.value)}
              onKeyDown={e => { if (e.key === 'Enter') ui.submit(); }} />
            <button id="clearSearch" className="icon-button subtle" aria-label="Clear search" hidden={!shell.query}
              onClick={() => ui.searchInput('')}>{icon('close')}</button>
          </div>
          <div className="top-actions"><button className="icon-button" data-route="settings" aria-label="Open settings"
            onClick={() => ui.navigate('settings')}>{icon('settings')}</button></div>
        </header>
        <div id="viewRoot" className="view-root"><div id="reactView">{region(currentView)}</div></div>
      </main>
      <aside id="contextPanel" className={`context-panel ${panelOpen ? 'open' : 'collapsed'}`} inert={!panelOpen}
        aria-label="Now playing context" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); ui.closePanel(); } }}>
        <div className="panel-header">
          <div className="panel-tabs" role="tablist" onKeyDown={e => {
            if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
            e.preventDefault();
            const next = panel === 'lyrics' ? 'queue' : 'lyrics';
            ui.setPanel(next);
            e.currentTarget.querySelector<HTMLButtonElement>(`[data-panel="${next}"]`)?.focus();
          }}>
            {(['lyrics', 'queue'] as const).map(name =>
              <button key={name} className={panel === name ? 'panel-tab active' : 'panel-tab'} data-panel={name}
                role="tab" aria-selected={panel === name} onClick={() => ui.setPanel(name)}>{name === 'lyrics' ? 'Lyrics' : 'Queue'}</button>)}
          </div>
          <button id="closeContextPanel" className="icon-button panel-close" aria-label="Collapse context panel"
            onClick={ui.closePanel}>{icon('close')}</button>
        </div>
        <div id="panelContent" className="panel-content">
          <div id="reactPanel">
            {panelOpen && <div key={panel} className="panel-view">{region(panel)}</div>}
          </div>
        </div>
      </aside>
    </div>
    <footer className="player-bar" aria-label="Playback controls">
      <div id="reactPlayer">{region('player')}</div>
    </footer>
    {dialog && <Boundary label="dialog" dismiss={ui.dismiss}><DialogView dialog={dialog} dismiss={ui.dismiss} /></Boundary>}
  </>;
}

export function mountApp(container: HTMLElement, ui: UI) {
  if (new URLSearchParams(window.location.search).get('preview') === 'calendar') {
    document.documentElement.classList.add('calendar-preview');
  }
  createRoot(container).render(<Boundary label="Seyn"><App ui={ui} /></Boundary>);
}
