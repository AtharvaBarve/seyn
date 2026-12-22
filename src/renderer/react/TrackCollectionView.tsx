import { createElement, useSyncExternalStore } from 'react';
import { bindTrackActions, EmptyState, TrackCollection } from './collection/TrackCollection';
import type { TrackCollectionSnapshot, TrackKeyActions, TrackPresentation } from './collection/TrackCollection';

type CollectionRoute = 'library' | 'history' | 'likes';
type HistorySort = 'first-played' | 'title';

export interface TrackCollectionViewProps extends TrackPresentation {
  route: CollectionRoute;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => TrackCollectionSnapshot & { historySort?: HistorySort };
  actions: TrackKeyActions & {
    browseFolder: () => Promise<void>;
    sortHistory: (sort: HistorySort) => void;
  };
}

const headings = {
  library: { title: 'Library', empty: 'Your library is empty' },
  history: { title: 'History', empty: 'Your history is empty' },
  likes: { title: 'Liked songs', empty: 'Nothing liked yet' },
};

export function TrackCollectionView({ route, subscribe, getSnapshot, actions, ...presentation }: TrackCollectionViewProps) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);
  const { tracks, historySort } = snapshot;
  const { title, empty } = headings[route];
  const count = tracks.length;
  const library = route === 'library';
  const subtitle = library
    ? (count ? `${count} local songs` : 'Choose a music folder')
    : `${count} ${count === 1 ? 'track' : 'tracks'}`;
  const description = library ? 'Choose a folder to add local music.' : 'Your saved music will appear here.';

  return (
    <section className="view">
      <div className={route === 'history' ? 'view-heading history-heading' : 'view-heading'}>
        <div><h1 className="view-title">{title}</h1><p className="view-subtitle">{subtitle}</p></div>
        {route === 'history' && count > 0 && (
          <label className="history-sort">
            Sort by
            <select className="setting-select" value={historySort} onChange={(event) => actions.sortHistory(event.currentTarget.value as HistorySort)}>
              <button type="button">{createElement('selectedcontent')}</button>
              <option value="first-played">Recently added</option>
              <option value="title">Song title (A–Z)</option>
            </select>
          </label>
        )}
      </div>
      {count ? (
        <TrackCollection {...snapshot} {...presentation} history={route === 'history'}
          actions={bindTrackActions(tracks, presentation.trackKey, actions)} />
      ) : (
        <EmptyState title={empty} description={description}>
          {library && <button className="round-action" data-browse-folder onClick={actions.browseFolder}>Choose music folder</button>}
        </EmptyState>
      )}
    </section>
  );
}
