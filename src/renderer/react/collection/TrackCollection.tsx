import { closestCenter, DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { createPortal } from 'react-dom';
import { VirtualList } from './VirtualList';
import { memo, useMemo, useState } from 'react';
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
};

const TrackRow = memo(function TrackRow({
  track, songKey, index, current, playing, liked, showLike, showAdd, reorderable,
  icons, artUrl, fallbackArt, formatTime,
}: RowProps) {
  const title = track.title || 'track';
  const duration = typeof track.duration === 'string' ? track.duration : track.duration ? formatTime(track.duration) : '—';
  return (
    <div className={current ? 'track-row current' : 'track-row'}
      data-song-key={songKey} data-track-index={index}>
      <span className="index">{playing ? collectionIcon(icons.equalizer) : index + 1}</span>
      <TrackArtwork url={artUrl(track)} fallback={fallbackArt} alt={`Artwork for ${title}`} />
      <button className="track-copy" data-play={songKey} title={reorderable ? 'Drag to reorder · Alt + Up or Down' : undefined}
        aria-keyshortcuts={reorderable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined} aria-label={`Play ${track.title ?? ''}`}>
        <strong>{track.title || 'Untitled'}</strong><small>{track.artist || track.author || 'Unknown artist'}</small>
      </button>
      <span className="duration">{duration}</span>
      {showLike && <button className={liked ? 'row-action liked' : 'row-action'} data-like={songKey}
        aria-label={`${liked ? 'Unlike' : 'Like'} ${title}`}>{collectionIcon(icons.heart)}</button>}
      {showAdd && <button className="row-action" data-add-playlist={songKey}
        aria-label={`Add ${title} to playlist`}>{collectionIcon(icons.plus)}</button>}
      {reorderable && <div className="playlist-actions">
        <button data-playlist-remove={index} aria-label={`Remove ${title} from playlist`}>{collectionIcon(icons.close)}</button>
      </div>}
    </div>
  );
});

function SortableTrack({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id });
  return <div ref={setNodeRef} className="playlist-sortable" data-lifted={isDragging || undefined}
    style={{ transform: CSS.Transform.toString(transform), transition }}
    onPointerDown={event => {
      if (!(event.target as Element).closest('button:not([data-play])')) listeners?.onPointerDown?.(event);
    }}>{children}</div>;
}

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
  const ids = useMemo(() => rows.map(row => row.key), [rows]);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragIndex = dragId === null ? -1 : ids.indexOf(dragId);
  const dragged = rows[dragIndex]?.track;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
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
    else if ('playlistRemove' in button.dataset) actions.editTrack?.(index, 0);
  }

  function renderRow({ track, songKey, key }: typeof rows[number], index: number) {
    const current = history ? index === currentHistoryIndex : currentKey === songKey;
    const row = <TrackRow key={key} track={track} songKey={songKey} index={index}
      current={current} playing={current && playing} liked={likedKeys.has(songKey)}
      showLike={Boolean(actions.like)} showAdd={Boolean(actions.add)} reorderable={reorderable}
      icons={icons} artUrl={artUrl} fallbackArt={fallbackArt} formatTime={formatTime} />;
    return reorderable ? <SortableTrack key={key} id={key}>{row}</SortableTrack> : row;
  }

  const list = rows.length >= 100
    ? <VirtualList rows={rows} dragged={dragIndex} render={index => renderRow(rows[index], index)} onClick={activate} />
    : <div className="list" data-count={rows.length} onClick={activate}>{rows.map(renderRow)}</div>;
  if (!reorderable) return list;

  return <DndContext sensors={sensors} collisionDetection={closestCenter}
    onDragStart={({ active }) => setDragId(String(active.id))}
    onDragCancel={() => setDragId(null)}
    onDragEnd={({ active, over }) => {
      setDragId(null);
      const from = ids.indexOf(String(active.id));
      const to = over ? ids.indexOf(String(over.id)) : -1;
      if (from >= 0 && to >= 0 && from !== to) actions.editTrack?.(from, to - from);
    }}>
    <div onKeyDown={event => {
      const button = (event.target as Element).closest('[data-play]');
      if (!button || !event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const index = Number(button.closest<HTMLElement>('[data-track-index]')?.dataset.trackIndex);
      const offset = event.key === 'ArrowUp' ? -1 : 1;
      if (rows[index + offset]) actions.editTrack?.(index, offset);
    }}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>{list}</SortableContext>
    </div>
    {createPortal(<DragOverlay dropAnimation={matchMedia('(prefers-reduced-motion: reduce)').matches ? null :
      { duration: 210, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
      {dragged && <div className="queue-drag-preview" aria-hidden="true">
        <TrackArtwork url={artUrl(dragged)} fallback={fallbackArt} />
        <span className="queue-copy"><strong>{dragged.title || 'Untitled'}</strong>
          <small>{dragged.artist || dragged.author || 'Unknown artist'}</small></span>
      </div>}
    </DragOverlay>, document.body)}
  </DndContext>;
}
