import { useSyncExternalStore } from 'react';
import { bindTrackActions, collectionIcon, TrackArtwork, TrackCollection } from './collection/TrackCollection';
import type { Track, TrackCollectionSnapshot, TrackKeyActions, TrackPresentation } from './collection/TrackCollection';

type HomeSnapshot = TrackCollectionSnapshot & Readonly<{
  continueListening: readonly Track[];
  hasLocalSongs: boolean;
  recommendationKind: 'personalized' | 'discovery' | null;
}>;

type HomeDestination = 'history' | 'search' | 'library';

export interface HomeViewProps extends TrackPresentation {
  icons: TrackPresentation['icons'] & Readonly<{ search: string; library: string; play: string }>;
  greeting: string;
  getSnapshot: () => HomeSnapshot;
  subscribe: (listener: () => void) => () => void;
  actions: Omit<TrackKeyActions, 'play'> & {
    play: (key: string, shelfKeys: readonly string[]) => void;
    navigate: (route: HomeDestination) => void;
  };
}

function SectionHeading({ title, route, label, navigate }: {
  title: string;
  route: HomeDestination;
  label: string;
  navigate: HomeViewProps['actions']['navigate'];
}) {
  return (
    <div className="section-heading">
      <h2>{title}</h2><button data-route={route} onClick={() => navigate(route)}>{label}</button>
    </div>
  );
}

function TrackCard({ track, songKey, url, backup, fallback, playIcon, play }: {
  track: Track;
  songKey: string;
  url: string;
  backup: string;
  fallback: string;
  playIcon: string;
  play: () => void;
}) {
  return (
    <button className="art-card" data-play={songKey} onClick={play}>
      <TrackArtwork url={url} backup={backup} fallback={fallback} alt={`Artwork for ${track.title || 'track'}`} />
      <span className="art-card-play" aria-hidden="true">{collectionIcon(playIcon)}</span>
      <strong>{track.title || 'Untitled'}</strong><small>{track.artist || 'Unknown artist'}</small>
    </button>
  );
}

export function HomeView({ getSnapshot, subscribe, greeting, actions, ...presentation }: HomeViewProps) {
  const { continueListening, hasLocalSongs, recommendationKind, ...collection } = useSyncExternalStore(subscribe, getSnapshot);
  const { tracks } = collection;
  const { icons, trackKey, artUrl, fallbackArt } = presentation;
  const cover = continueListening.map(track => artUrl(track, { card: true })).find(url => url && url !== fallbackArt);
  const shelfTitle = recommendationKind === 'personalized' ? 'Made for you'
    : recommendationKind === 'discovery' ? 'Discover' : 'From your library';

  return (
    <section className="view home-view">
      <header className="home-masthead">
        {cover && <img key={cover} className="home-cover" src={cover} alt="" decoding="async"
          onError={event => { event.currentTarget.hidden = true; }} />}
        <h1 className="home-greeting">{greeting}</h1>
      </header>
      {continueListening.length ? (
        <section className="content-section">
          <SectionHeading title="Continue listening" route="history" label="See history" navigate={actions.navigate} />
          <div className="art-strip">
            {continueListening.map((track) => {
              const key = trackKey(track);
              return <TrackCard key={key} track={track} songKey={key} url={artUrl(track, { card: true })} backup={artUrl(track)}
                fallback={fallbackArt} playIcon={icons.play} play={() => actions.play(key, continueListening.map(trackKey))} />;
            })}
          </div>
        </section>
      ) : (
        <div className="start-actions">
          <button data-route="search" onClick={() => actions.navigate('search')}>{collectionIcon(icons.search)} Search music</button>
          <button data-route="library" onClick={() => actions.navigate('library')}>
            {collectionIcon(icons.library)} {hasLocalSongs ? 'Open library' : 'Add local music'}
          </button>
        </div>
      )}
      {tracks.length > 0 && (
        <section className="content-section">
          <SectionHeading title={shelfTitle}
            route={recommendationKind ? 'search' : 'library'}
            label={recommendationKind ? 'Explore' : 'Open library'} navigate={actions.navigate} />
          <TrackCollection {...collection} {...presentation} actions={bindTrackActions(tracks, trackKey, {
            ...actions,
            play: (key) => actions.play(key, tracks.map(trackKey)),
          })} />
        </section>
      )}
    </section>
  );
}
