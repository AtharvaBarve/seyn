import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { CSSProperties, SyntheticEvent } from 'react';
import { collectionIcon } from './collection/TrackCollection';

type Panel = 'lyrics' | 'queue';

type Selection<T> = {
  getSnapshot: () => T;
  subscribe: (listener: () => void) => () => void;
};

type Controls = Readonly<{
  playing: boolean;
  shuffle: boolean;
  autoReplay: boolean;
  volume: number;
  muted: boolean;
  openPanel: Panel | null;
}>;

type CompactTrack = Readonly<{ title: string; artwork: string; artworkAlt: string; subtitle: string }>;

type ExpandedTrack = Readonly<{
  key: string | null;
  previousView: string;
  liked: boolean;
  playbackStatus: string;
  playbackError: string;
  title: string;
  artist: string;
  album: string;
  artwork: string;
  highArtwork: string;
  artworkAlt: string;
}>;

type PlayerIcon = 'play' | 'pause' | 'shuffle' | 'previous' | 'next' | 'repeat' | 'repeatOne' | 'mute' | 'volume' |
  'lyrics' | 'queue' | 'down' | 'heart' | 'more';

interface PlayerProps {
  controls: Selection<Controls>;
  connectProgress: (range: HTMLInputElement, elapsed: HTMLElement, duration: HTMLElement) => () => void;
  icons: Readonly<Record<PlayerIcon, string>>;
  fallbackArt: string;
  actions: {
    toggle: () => void;
    previous: () => void;
    next: () => void;
    shuffle: () => void;
    repeat: () => void;
    mute: () => void;
    panel: (panel: Panel, trigger: HTMLButtonElement) => void;
    seek: (seconds: number) => void;
    volume: (value: string, expanded: boolean) => void;
  };
}

export interface CompactPlayerProps extends PlayerProps {
  track: Selection<CompactTrack>;
  expand: () => void;
}

export interface NowPlayingProps extends PlayerProps {
  track: Selection<ExpandedTrack>;
  collapse: () => void;
  like: (key: string) => void;
  add: (key: string) => void;
  promoteArtwork: (image: HTMLImageElement, highResolution: string) => (() => void) | undefined;
}

type ControlProps = Pick<PlayerProps, 'actions' | 'icons'> & { controls: Controls; expanded?: boolean };

function Transport({ actions, icons, controls, expanded = false }: ControlProps) {
  const repeatLabel = controls.autoReplay ? 'Repeat one' : 'Repeat off';
  return (
    <div className={expanded ? 'hero-transport' : 'transport'}>
      <button className={`transport-button${controls.shuffle ? ' active' : ''}`} data-action="shuffle" aria-label="Shuffle"
        aria-pressed={controls.shuffle} onClick={actions.shuffle}>{collectionIcon(icons.shuffle)}</button>
      <button className="transport-button" data-action="previous" aria-label="Previous" onClick={actions.previous}>
        {collectionIcon(icons.previous)}
      </button>
      <button id={expanded ? undefined : 'playButton'} className="play-button" data-action="toggle"
        aria-label={controls.playing ? 'Pause' : 'Play'} onClick={actions.toggle}>
        {collectionIcon(controls.playing ? icons.pause : icons.play)}
      </button>
      <button className="transport-button" data-action="next" aria-label="Next" onClick={actions.next}>
        {collectionIcon(icons.next)}
      </button>
      <button className={`transport-button${controls.autoReplay ? ' active' : ''}`} data-action="repeat"
        title={repeatLabel} aria-label={repeatLabel} aria-pressed={controls.autoReplay} onClick={actions.repeat}>
        {collectionIcon(controls.autoReplay ? icons.repeatOne : icons.repeat)}
      </button>
    </div>
  );
}

function Volume({ actions, icons, controls, expanded = false }: ControlProps) {
  const value = controls.muted ? 0 : controls.volume;
  return (
    <>
      <button className="icon-button" id={expanded ? undefined : 'muteButton'} data-action={expanded ? 'mute' : undefined}
        aria-label={controls.muted ? 'Unmute' : 'Mute'} onClick={actions.mute}>
        {collectionIcon(controls.muted ? icons.mute : icons.volume)}
      </button>
      <input id={expanded ? 'expandedVolume' : 'volume'} type="range" min="0" max="1" step="0.01" value={value}
        style={{ '--progress': `${value * 100}%` } as CSSProperties} aria-label={expanded ? 'Expanded volume' : 'Volume'}
        onChange={(event) => actions.volume(event.currentTarget.value, expanded)} />
    </>
  );
}

function PanelButtons({ actions, controls, icons, expanded = false }: ControlProps) {
  return (['lyrics', 'queue'] as const).map((panel) => {
    const label = panel === 'lyrics' ? 'Lyrics' : 'Queue';
    return (
      <button key={panel} id={expanded ? undefined : `player${label}`} className={expanded ? undefined : 'icon-button'}
        data-context={expanded ? panel : undefined} aria-controls="contextPanel" aria-expanded={controls.openPanel === panel}
        aria-label={expanded ? undefined : `Toggle ${panel}`} onClick={(event) => actions.panel(panel, event.currentTarget)}>
        {collectionIcon(icons[panel])}{expanded && ` ${label}`}
      </button>
    );
  });
}

function Progress({ connectProgress, seek, expanded = false }: Pick<PlayerProps, 'connectProgress'> &
  { seek: PlayerProps['actions']['seek']; expanded?: boolean }) {
  const range = useRef<HTMLInputElement>(null);
  const elapsed = useRef<HTMLSpanElement>(null);
  const duration = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (range.current && elapsed.current && duration.current) return connectProgress(range.current, elapsed.current, duration.current);
  }, [connectProgress]);

  // The media clock writes these three nodes directly. React owns their layout and the seek event.
  const slider = <input ref={range} id={expanded ? 'heroSeek' : 'seek'} type="range" min="0" max="1" defaultValue="0"
    aria-label={expanded ? 'Seek current song' : 'Seek'} onInput={(event) => seek(event.currentTarget.valueAsNumber)} />;
  return expanded ? (
    <div className="now-progress">{slider}<div className="progress-labels">
      <span ref={elapsed}>0:00</span><span ref={duration}>0:00</span>
    </div></div>
  ) : (
    <div className="progress-row"><span id="elapsed" ref={elapsed}>0:00</span>
      {slider}<span id="duration" ref={duration}>0:00</span></div>
  );
}

function restoreArtwork(event: SyntheticEvent<HTMLImageElement>, fallback: string) {
  if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
}

export function CompactPlayer({ track, controls, expand, connectProgress, actions, icons, fallbackArt }: CompactPlayerProps) {
  const identity = useSyncExternalStore(track.subscribe, track.getSnapshot);
  const playback = useSyncExternalStore(controls.subscribe, controls.getSnapshot);
  const controlProps = { actions, icons, controls: playback };
  return (
    <>
      <button id="miniPlayer" className="mini-track" aria-label="Open now playing" onClick={expand}>
        <img id="miniArt" src={identity.artwork} alt={identity.artworkAlt} onError={(event) => restoreArtwork(event, fallbackArt)} />
        <span><strong id="miniTitle">{identity.title}</strong><small id="miniArtist">{identity.subtitle}</small></span>
      </button>
      <div className="player-controls">
        <Transport {...controlProps} />
        <Progress connectProgress={connectProgress} seek={actions.seek} />
      </div>
      <div className="player-actions"><PanelButtons {...controlProps} /><Volume {...controlProps} /></div>
    </>
  );
}

function HeroArtwork({ track, fallbackArt, promoteArtwork }: Pick<NowPlayingProps, 'fallbackArt' | 'promoteArtwork'> &
  { track: ExpandedTrack }) {
  const image = useRef<HTMLImageElement>(null);
  const { artwork, highArtwork, artworkAlt } = track;
  useLayoutEffect(() => {
    if (image.current) return promoteArtwork(image.current, highArtwork);
  }, [artwork, highArtwork, promoteArtwork]);

  return <div className="hero-art-wrap"><img ref={image} className="hero-art" src={artwork} data-highres={highArtwork}
    alt={`Album artwork for ${artworkAlt}`} loading="eager" decoding="async"
    onError={(event) => restoreArtwork(event, fallbackArt)} /></div>;
}

export function NowPlaying({ track, controls, collapse, like, add, promoteArtwork, connectProgress, actions, icons, fallbackArt }: NowPlayingProps) {
  const identity = useSyncExternalStore(track.subscribe, track.getSnapshot);
  const playback = useSyncExternalStore(controls.subscribe, controls.getSnapshot);
  const { key, previousView, title, artist, album, liked, playbackStatus, playbackError } = identity;
  if (key === null) return (
    <section className="view"><div className="view-heading"><div>
      <h1 className="view-title">Nothing playing</h1><p className="view-subtitle">Choose a song from your library or search.</p>
    </div></div></section>
  );

  const controlProps = { actions, icons, controls: playback, expanded: true };
  return (
    <section className="view">
      <div className="now-playing">
        <button className="collapse-now" data-collapse-now aria-label="Collapse Now Playing" onClick={collapse}>
          {collectionIcon(icons.down)}<span>Back to {previousView}</span>
        </button>
        <div className="now-center">
          <HeroArtwork key={JSON.stringify([identity.artwork, identity.highArtwork])} track={identity}
            fallbackArt={fallbackArt} promoteArtwork={promoteArtwork} />
          <div className="now-copy">
            <div className="now-title-row"><h1 className="now-title">{title}</h1><div className="identity-actions">
              <button className={`icon-action${liked ? ' active' : ''}`} data-like={key} aria-label="Like track"
                aria-pressed={liked} onClick={() => like(key)}>{collectionIcon(icons.heart)}</button>
              <button className="icon-action" data-add-playlist={key} aria-label="More track actions"
                onClick={() => add(key)}>{collectionIcon(icons.more)}</button>
            </div></div>
            <p className="now-artist">{artist} {album && <span className="muted">· {album}</span>}</p>
            <Progress connectProgress={connectProgress} seek={actions.seek} expanded />
            <Transport {...controlProps} />
            <div className="expanded-volume"><Volume {...controlProps} /></div>
            <div className="now-panel-actions"><PanelButtons {...controlProps} /></div>
            {playbackStatus === 'preparing' ? <div className="playback-status buffering-indicator">Preparing playback…</div>
              : playbackError && <div className="playback-status playback-error">{playbackError}</div>}
          </div>
        </div>
      </div>
    </section>
  );
}
