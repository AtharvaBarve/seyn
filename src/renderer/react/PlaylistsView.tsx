import { useRef, useSyncExternalStore } from 'react';
import { collectionIcon, EmptyState, TrackArtwork, TrackCollection } from './collection/TrackCollection';
import type { Track, TrackPresentation } from './collection/TrackCollection';

type Playlist = Readonly<{ id: string; name: string; songs?: readonly Track[] }>;

type PlaylistsSnapshot = Readonly<{
  playlists: readonly Playlist[] | null;
  selected: Playlist | null;
  liked: readonly string[] | null;
  currentKey: string | null;
  playing: boolean;
}>;

export interface PlaylistsProps extends TrackPresentation {
  getSnapshot: () => PlaylistsSnapshot;
  subscribe: (listener: () => void) => () => void;
  actions: {
    open: (id: string) => void;
    back: () => void;
    create: () => void;
    delete: () => void;
    editTrack: (index: number, offset: number) => void;
    move: (id: string, index: number, offset: number, track: Track) => void;
    play: (index: number) => void;
    like: (index: number) => void;
    add: (index: number) => void;
  };
  icons: TrackPresentation['icons'] & Readonly<{ trash: string }>;
}

export function PlaylistsView({ subscribe, getSnapshot, actions, ...presentation }: PlaylistsProps) {
  const { playlists, selected, liked, currentKey, playing } = useSyncExternalStore(subscribe, getSnapshot);
  const drag = useRef<{ id: string; index: number; track: Track } | null>(null);
  const { icons, artUrl, fallbackArt } = presentation;
  if (!selected) return (
    <section className="view">
      <div className="view-heading">
        <h1 className="view-title">Playlists</h1>
        <button className="round-action" data-new-playlist onClick={actions.create}>{collectionIcon(icons.plus)} New playlist</button>
      </div>
      <div className="playlist-list">
        {playlists?.length ? playlists.map((playlist) => {
          const count = playlist.songs?.length ?? 0;
          return (
            <div className="playlist-card" key={playlist.id}>
              <button data-open-playlist={playlist.id} onClick={() => actions.open(playlist.id)}>
                <span className="playlist-art"><TrackArtwork url={artUrl(playlist.songs?.[0], { card: true })} fallback={fallbackArt} /></span>
                <span className="playlist-card-copy"><h3>{playlist.name}</h3><p>{count} {count === 1 ? 'song' : 'songs'}</p></span>
              </button>
            </div>
          );
        }) : <EmptyState title="No playlists yet" description="Create one from any track." />}
      </div>
    </section>
  );

  const songs = selected.songs;
  const count = songs?.length ?? 0;
  return (
    <section className="view playlist-detail"
      onDragStart={event => {
        drag.current = null;
        const index = Number((event.target as Element).closest<HTMLElement>('[data-track-index]')?.dataset.trackIndex);
        const track = songs?.[index];
        if (!track) return;
        drag.current = { id: selected.id, index, track };
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('application/x-seyn-playlist-track', presentation.trackKey(track));
      }}
      onDragOver={event => {
        if (!drag.current || !(event.target as Element).closest('[data-track-index]')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }}
      onDragEnd={() => { drag.current = null; }}
      onDrop={event => {
        const source = drag.current;
        drag.current = null;
        const row = (event.target as Element).closest<HTMLElement>('[data-track-index]');
        if (!row || !source || source.id !== selected.id ||
            event.dataTransfer.getData('application/x-seyn-playlist-track') !== presentation.trackKey(source.track)) return;
        event.preventDefault();
        const offset = Number(row.dataset.trackIndex) - source.index;
        if (offset) actions.move(source.id, source.index, offset, source.track);
      }}>
      <div className="playlist-tools">
        <button className="round-action" data-playlist-back onClick={actions.back}>{collectionIcon(icons.down)} All playlists</button>
        <button className="round-action" data-delete-playlist onClick={actions.delete}>{collectionIcon(icons.trash)} Delete playlist</button>
      </div>
      <div className="view-heading">
        <div><h1 className="view-title">{selected.name}</h1><p className="view-subtitle">{count === 1 ? '1 song' : `${count} songs`}</p></div>
      </div>
      {songs?.length
        ? <TrackCollection key={selected.id} tracks={songs} liked={liked} currentKey={currentKey} playing={playing} actions={actions} {...presentation} />
        : <EmptyState title="This playlist is empty" description="Your saved music will appear here." />}
    </section>
  );
}
