import { createPortal } from 'react-dom';
import { closestCenter, DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS as dragCSS } from '@dnd-kit/utilities';
import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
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
    <div className={current ? 'queue-row current' : 'queue-row'} data-queue-entry={entryId}>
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

const easing = 'cubic-bezier(.2,.8,.2,1)';

function SortableRow({ entry, ...presentation }: QueuePresentation & { entry: QueueEntry }) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: entry.entryId, transition: { duration: 190, easing },
  });
  return <div ref={setNodeRef} className="queue-sortable" data-lifted={isDragging || undefined}
    style={{ transform: dragCSS.Transform.toString(transform), transition }}
    onPointerDown={event => {
      if (!(event.target as Element).closest('button')) listeners?.onPointerDown?.(event);
    }}>
    <QueueRow entry={entry} {...presentation} />
  </div>;
}

export function QueuePanel({ getSnapshot, subscribe, actions, ...presentation }: QueuePanelProps) {
  const { current, upcoming, label } = useSyncExternalStore(subscribe, getSnapshot);
  const container = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = upcoming.find(entry => entry.entryId === activeId);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    const button = (event.target as Element).closest<HTMLButtonElement>('.queue-sortable [data-play-queue]');
    const id = button?.dataset.playQueue;
    if (!id) return;
    event.preventDefault();
    focusTarget.current = id;
    if (!actions.moveRelative(id, event.key === 'ArrowUp' ? -1 : 1)) focusTarget.current = null;
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={({ active, over, activatorEvent, delta }) => {
        setActiveId(null);
        const bounds = container.current?.getBoundingClientRect();
        if (bounds && activatorEvent instanceof PointerEvent) {
          const x = activatorEvent.clientX + delta.x;
          if (x < bounds.left || x > bounds.right) return;
        }
        if (over && active.id !== over.id) actions.move(String(active.id), String(over.id));
      }}>
    <div className="queue" ref={container} onClick={playOrRemove} onKeyDown={reorderWithKeyboard}>
      {current && <><div className="queue-section-label">{label}</div><QueueRow {...presentation} entry={current} current /></>}
      <div className="queue-heading">
        <span>Up next · {upcoming.length}</span>
        <span><button data-add-queue onClick={actions.add}>+ Add</button>{' '}<button data-clear-queue onClick={actions.clear}>Clear</button></span>
      </div>
      {upcoming.length
        ? <SortableContext items={upcoming.map(entry => entry.entryId)} strategy={verticalListSortingStrategy}>
            {upcoming.map(entry => <SortableRow key={entry.entryId} entry={entry} {...presentation} />)}
          </SortableContext>
        : <div className="queue-empty"><strong>Nothing queued</strong><span>Add tracks from search or your library.</span></div>}
    </div>
    {createPortal(<DragOverlay dropAnimation={reducedMotion ? null : { duration: 210, easing }}>
      {active && <div className="queue-drag-preview" aria-hidden="true">
        <TrackArtwork url={presentation.artUrl(active.track)} fallback={presentation.fallbackArt} />
        <span className="queue-copy"><strong>{active.track.title || 'Untitled'}</strong>
          <small>{active.track.artist || 'Unknown artist'}</small></span>
      </div>}
    </DragOverlay>, document.body)}
    </DndContext>
  );
}
