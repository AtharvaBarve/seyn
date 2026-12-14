import { memo, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { DragEvent, KeyboardEvent, MouseEvent } from 'react';
import { collectionIcon, TrackArtwork } from './collection/TrackCollection';
import type { Track, TrackPresentation } from './collection/TrackCollection';

type QueueEntry = Readonly<{ entryId: string; track: Track }>;

type QueueSnapshot = Readonly<{
  current: QueueEntry | null;
  upcoming: readonly QueueEntry[];
  label: string;
}>;

type QueuePresentation = Pick<TrackPresentation, 'artUrl' | 'fallbackArt' | 'formatTime'> & {
  durationSeconds: (track: Track) => number;
  icons: Readonly<{ close: string; next: string }>;
};

export interface QueuePanelProps extends QueuePresentation {
  getSnapshot: () => QueueSnapshot;
  subscribe: (listener: () => void) => () => void;
  actions: {
    add: () => void;
    clear: () => void;
    play: (id: string) => void;
    remove: (id: string) => void;
    move: (from: string, to: string) => boolean;
    moveRelative: (id: string, offset: number) => boolean;
  };
}

const QueueRow = memo(function QueueRow({ entry, current = false, artUrl, fallbackArt, durationSeconds, formatTime, icons }:
  QueuePresentation & { entry: QueueEntry; current?: boolean }) {
  const { track, entryId } = entry;
  const title = track.title || 'track';
  const duration = durationSeconds(track);
  return (
    <div className={current ? 'queue-row current' : 'queue-row'} data-queue-entry={entryId} draggable={!current}>
      <TrackArtwork url={artUrl(track)} fallback={fallbackArt} />
      <span className="queue-copy"><strong>{track.title || 'Untitled'}</strong><small>{track.artist || 'Unknown artist'}</small></span>
      <span className="queue-duration">{duration ? formatTime(duration) : '—'}</span>
      <button className="queue-remove" data-play-queue={entryId} aria-label={`Play ${title}`}
        title={current ? undefined : 'Play · Alt + Up or Down to reorder'}
        aria-keyshortcuts={current ? undefined : 'Alt+ArrowUp Alt+ArrowDown'}>{collectionIcon(icons.next)}</button>
      <button className="queue-remove" data-remove-queue={entryId} disabled={current}
        aria-label={`Remove ${title}`}>{collectionIcon(icons.close)}</button>
    </div>
  );
});

const dragType = 'application/x-seyn-queue-entry';

export function QueuePanel({ getSnapshot, subscribe, actions, ...presentation }: QueuePanelProps) {
  const { current, upcoming, label } = useSyncExternalStore(subscribe, getSnapshot);
  const container = useRef<HTMLDivElement>(null);
  const dragSource = useRef<HTMLElement | null>(null);
  const focusTarget = useRef<string | null>(null);

  useLayoutEffect(() => {
    const id = focusTarget.current;
    if (!id) return;
    focusTarget.current = null;
    container.current?.querySelector<HTMLButtonElement>(`[data-play-queue="${CSS.escape(id)}"]`)?.focus();
  }, [upcoming]);

  function playOrRemove(event: MouseEvent<HTMLDivElement>) {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (button?.dataset.playQueue) actions.play(button.dataset.playQueue);
    else if (button?.dataset.removeQueue && !button.disabled) actions.remove(button.dataset.removeQueue);
  }

  function reorderWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    const button = (event.target as Element).closest<HTMLButtonElement>('[draggable="true"] [data-play-queue]');
    const id = button?.dataset.playQueue;
    if (!id) return;
    event.preventDefault();
    focusTarget.current = id;
    if (!actions.moveRelative(id, event.key === 'ArrowUp' ? -1 : 1)) focusTarget.current = null;
  }

  function clearDrag() {
    dragSource.current?.classList.remove('dragging');
    dragSource.current = null;
  }

  function beginDrag(event: DragEvent<HTMLDivElement>) {
    clearDrag();
    const row = (event.target as Element).closest<HTMLElement>('[draggable="true"][data-queue-entry]');
    if (!row?.dataset.queueEntry) return;
    dragSource.current = row;
    row.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(dragType, row.dataset.queueEntry);
  }

  function allowDrop(event: DragEvent<HTMLDivElement>) {
    if (!dragSource.current || !(event.target as Element).closest('[draggable="true"][data-queue-entry]')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    const source = dragSource.current?.dataset.queueEntry;
    const target = (event.target as Element).closest<HTMLElement>('[draggable="true"][data-queue-entry]')?.dataset.queueEntry;
    clearDrag();
    if (!source || !target || event.dataTransfer.getData(dragType) !== source) return;
    event.preventDefault();
    actions.move(source, target);
  }

  return (
    <div className="queue" ref={container} onClick={playOrRemove} onKeyDown={reorderWithKeyboard}
      onDragStart={beginDrag} onDragEnd={clearDrag} onDragOver={allowDrop} onDrop={drop}>
      {current && <><div className="queue-section-label">{label}</div><QueueRow {...presentation} entry={current} current /></>}
      <div className="queue-heading">
        <span>Up next · {upcoming.length}</span>
        <span><button data-add-queue onClick={actions.add}>+ Add</button>{' '}<button data-clear-queue onClick={actions.clear}>Clear</button></span>
      </div>
      {upcoming.length
        ? upcoming.map((entry) => <QueueRow key={entry.entryId} entry={entry} {...presentation} />)
        : <div className="queue-empty"><strong>Nothing queued</strong><span>Add tracks from search or your library.</span></div>}
    </div>
  );
}
