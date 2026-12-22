import { VirtualList } from './VirtualList';
import { memo, useMemo } from 'react';
import type { MouseEvent, ReactNode } from 'react';

export type Track = Readonly<{
  id?: string;
  historyEntryId?: string;
  title?: string;
  artist?: string;
  author?: string;
  duration?: string | number;
}>;

type TrackIconName = 'down' | 'close' | 'heart' | 'plus' | 'equalizer';
export type TrackIcons = Readonly<Record<TrackIconName, string>>;
export type TrackPresentation = {
  trackKey: (track: Track) => string;
  artUrl: (track?: Track, options?: { card: boolean }) => string;
  fallbackArt: string;
  formatTime: (duration: number) => string;
  icons: TrackIcons;
};

type TrackActions = {
  play: (index: number) => void;
  like?: (index: number) => void;
  add?: (index: number) => void;
  editTrack?: (index: number, offset: number) => void;
};

export type TrackKeyActions = {
  play: (key: string) => void;
  like: (key: string) => void;
  add: (key: string) => void;
};

export type TrackCollectionSnapshot = Readonly<{
  tracks: readonly Track[];
  liked: readonly string[] | null;
  currentKey: string | null;
  playing: boolean;
}>;

export function bindTrackActions(tracks: readonly Track[], trackKey: TrackPresentation['trackKey'], actions: TrackKeyActions): TrackActions {
  const atIndex = (action: (key: string) => void) => (index: number) => {
    const track = tracks[index];
    if (track) action(trackKey(track));
  };
  return { play: atIndex(actions.play), like: atIndex(actions.like), add: atIndex(actions.add) };
}

export function collectionIcon(path: string) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: path }} />;
}

export function EmptyState({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="empty"><div><strong>{title}</strong><span>{description}</span>{children}</div></div>;
}

export function TrackArtwork({ url, backup, fallback, alt = '' }: { url: string; backup?: string; fallback: string; alt?: string }) {
  return <img src={url} alt={alt} draggable={false} decoding="async" onError={({ currentTarget }) => {
    const failed = currentTarget.getAttribute('src');
    if (failed === url && backup && backup !== url) currentTarget.src = backup;
    else if (failed !== fallback) currentTarget.src = fallback;
  }} />;
}

type RowProps = Omit<TrackPresentation, 'trackKey'> & {
  track: Track;
  songKey: string;
  index: number;
  current: boolean;
  playing: boolean;
  liked: boolean;
  showLike: boolean;
  showAdd: boolean;
  reorderable: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
};

const TrackRow = memo(function TrackRow({
  track, songKey, index, current, playing, liked, showLike, showAdd, reorderable,
  canMoveUp, canMoveDown, icons, artUrl, fallbackArt, formatTime,
}: RowProps) {
  const title = track.title || 'track';
  const duration = typeof track.duration === 'string' ? track.duration : track.duration ? formatTime(track.duration) : '—';
  return (
    <div className={current ? 'track-row current' : 'track-row'}
      data-song-key={songKey} data-track-index={index} draggable={canMoveUp || canMoveDown}>
      <span className="index">{playing ? collectionIcon(icons.equalizer) : index + 1}</span>
      <TrackArtwork url={artUrl(track)} fallback={fallbackArt} alt={`Artwork for ${title}`} />
      <button className="track-copy" data-play={songKey} aria-label={`Play ${track.title ?? ''}`}>
        <strong>{track.title || 'Untitled'}</strong><small>{track.artist || track.author || 'Unknown artist'}</small>
      </button>
      <span className="duration">{duration}</span>
      {showLike && <button className={liked ? 'row-action liked' : 'row-action'} data-like={songKey}
        aria-label={`${liked ? 'Unlike' : 'Like'} ${title}`}>{collectionIcon(icons.heart)}</button>}
      {showAdd && <button className="row-action" data-add-playlist={songKey}
        aria-label={`Add ${title} to playlist`}>{collectionIcon(icons.plus)}</button>}
      {reorderable && <div className="playlist-actions">
        <button data-playlist-up={index} aria-label={`Move ${title} up`} disabled={!canMoveUp}>{collectionIcon(icons.down)}</button>
        <button data-playlist-down={index} aria-label={`Move ${title} down`} disabled={!canMoveDown}>{collectionIcon(icons.down)}</button>
        <button data-playlist-remove={index} aria-label={`Remove ${title} from playlist`}>{collectionIcon(icons.close)}</button>
      </div>}
    </div>
  );
});

interface TrackCollectionProps extends TrackPresentation, TrackCollectionSnapshot {
  actions: TrackActions;
  history?: boolean;
}

export function TrackCollection({
  tracks, liked, currentKey, playing, actions, trackKey, icons, artUrl, fallbackArt, formatTime, history = false,
}: TrackCollectionProps) {
  const rows = useMemo(() => {
    const occurrences = new Map<string, number>();
    return tracks.map(track => {
      const songKey = trackKey(track);
      if (history && track.historyEntryId) return { track, songKey, key: track.historyEntryId };
      const occurrence = occurrences.get(songKey) ?? 0;
      occurrences.set(songKey, occurrence + 1);
      return { track, songKey, key: JSON.stringify([songKey, occurrence]) };
    });
  }, [tracks, trackKey, history]);
  const likedKeys = useMemo(() => new Set(liked), [liked]);
  const reorderable = Boolean(actions.editTrack);
  const currentHistoryIndex = history ? rows.findIndex(row => row.songKey === currentKey) : -1;

  function activate(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) return;
    const row = event.target.closest<HTMLElement>('[data-track-index]');
    if (!row || !event.currentTarget.contains(row)) return;
    const index = Number(row.dataset.trackIndex);
    const button = event.target.closest('button');
    if (button?.disabled) return;
    if (!button || 'play' in button.dataset) actions.play(index);
    else if ('like' in button.dataset) actions.like?.(index);
    else if ('addPlaylist' in button.dataset) actions.add?.(index);
    else if ('playlistUp' in button.dataset) actions.editTrack?.(index, -1);
    else if ('playlistDown' in button.dataset) actions.editTrack?.(index, 1);
    else if ('playlistRemove' in button.dataset) actions.editTrack?.(index, 0);
  }

  function renderRow({ track, songKey, key }: typeof rows[number], index: number) {
    const current = history ? index === currentHistoryIndex : currentKey === songKey;
    return <TrackRow key={key} track={track} songKey={songKey} index={index}
      current={current} playing={current && playing} liked={likedKeys.has(songKey)}
      showLike={Boolean(actions.like)} showAdd={Boolean(actions.add)} reorderable={reorderable}
      canMoveUp={reorderable && index > 0} canMoveDown={reorderable && index < rows.length - 1}
      icons={icons} artUrl={artUrl} fallbackArt={fallbackArt} formatTime={formatTime} />;
  }

  if (rows.length >= 100) {
    return <VirtualList rows={rows} render={index => renderRow(rows[index], index)} onClick={activate} />;
  }
  return <div className="list" data-count={rows.length} onClick={activate}>{rows.map(renderRow)}</div>;
}
