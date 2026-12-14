import { Fragment, memo, useEffect, useRef, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { EmptyState } from './collection/TrackCollection';

type Lyric = Readonly<{ text?: string; start?: string | number | null; active?: boolean }>;

type LyricsSnapshot = Readonly<{
  track: string | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  text: string;
  lines: readonly Lyric[];
  sync: boolean;
}>;

export interface LyricsPanelProps {
  getSnapshot: () => LyricsSnapshot;
  subscribe: (listener: () => void) => () => void;
  cursor: {
    getSnapshot: () => number;
    subscribe: (listener: () => void) => () => void;
  };
  actions: {
    retry: () => Promise<void>;
    seek: (seconds: number) => void;
  };
  scrollToLine: (line: Element) => void;
}

const LyricLine = memo(function LyricLine({ line, index, active, seek }:
  { line: Lyric; index: number; active: boolean; seek: LyricsPanelProps['actions']['seek'] }) {
  const start = Number(line.start);
  const seekable = Number.isFinite(start);
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    seek(start);
  }
  const interactive = seekable ? {
    role: 'button',
    tabIndex: 0,
    'aria-label': `Seek to ${line.text ?? ''}`,
    'data-lyric-start': start,
    onClick: () => seek(start),
    onKeyDown,
  } : {};
  return <div className={`lyric-line${active ? ' active' : ''}${seekable ? ' seekable' : ''}`}
    data-lyric-index={index} {...interactive}>{line.text}</div>;
});

const inactiveCursor = {
  subscribe: () => () => {},
  getSnapshot: () => -1,
};

function TimedLyrics({ lines, sync, cursor, seek, scrollToLine }: Pick<LyricsSnapshot, 'lines' | 'sync'> &
  Pick<LyricsPanelProps, 'cursor' | 'scrollToLine'> & { seek: LyricsPanelProps['actions']['seek'] }) {
  const source = sync ? cursor : inactiveCursor;
  const active = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const lyrics = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (active < 0) return;
    const line = lyrics.current?.querySelector(`[data-lyric-index="${active}"]`);
    if (line) scrollToLine(line);
  }, [active, lines, scrollToLine]);

  return <div className="lyrics" ref={lyrics}>{lines.map((line, index) =>
    <LyricLine key={index} line={line} index={index} active={sync ? active === index : Boolean(line.active)} seek={seek} />)}</div>;
}

export function LyricsPanel({ getSnapshot, subscribe, cursor, actions, scrollToLine }: LyricsPanelProps) {
  const { track, status, text, lines, sync } = useSyncExternalStore(subscribe, getSnapshot);
  if (track === null) return <EmptyState title="No track selected" description="Lyrics will appear here." />;
  if (status === 'loading' && !lines.length && !text) return <p role="status">Loading lyrics…</p>;
  if (status === 'error') return <><p role="alert">Couldn’t load lyrics.</p>
    <button className="retry-button" data-retry-lyrics onClick={actions.retry}>Try again</button></>;
  if (lines.length) return <TimedLyrics key={track} lines={lines} sync={sync} cursor={cursor} seek={actions.seek} scrollToLine={scrollToLine} />;
  if (text) return <div className="lyrics"><div className="lyric-line active">{text.split('\n').map((line, index) =>
    <Fragment key={index}>{index > 0 && <br />}{line}</Fragment>)}</div></div>;
  return <EmptyState title="Lyrics unavailable" description="No lyrics were returned for this track." />;
}
