import { useSyncExternalStore } from 'react';
import { bindTrackActions, EmptyState, TrackCollection } from './collection/TrackCollection';
import type { TrackCollectionSnapshot, TrackKeyActions, TrackPresentation } from './collection/TrackCollection';

const categories = { songs: 'Songs', videos: 'Videos' } as const;
type Category = keyof typeof categories;

type SearchSnapshot = TrackCollectionSnapshot & Readonly<{
  status: 'idle' | 'loading' | 'error' | 'ready';
  category: Category;
}>;

export interface SearchViewProps extends TrackPresentation {
  getSnapshot: () => SearchSnapshot;
  subscribe: (listener: () => void) => () => void;
  actions: TrackKeyActions & {
    selectCategory: (category: Category) => void;
    retry: () => Promise<void>;
  };
}

export function SearchView({ getSnapshot, subscribe, actions, ...presentation }: SearchViewProps) {
  const { status, category, ...collection } = useSyncExternalStore(subscribe, getSnapshot);
  const { tracks } = collection;
  const subtitle = status === 'loading' ? 'Searching…' : status === 'error' ? 'Search unavailable' : `${tracks.length} results`;
  const searched = status === 'ready';

  return (
    <section className="view search-view">
      <div className="view-heading">
        <div><h1 className="view-title">Search</h1><p className="view-subtitle">{subtitle}</p></div>
      </div>
      <div className="category-tabs">
        {(['songs', 'videos'] as const).map((value) => (
          <button key={value} type="button" className={category === value ? 'category-tab active' : 'category-tab'}
            aria-pressed={category === value} data-category={value} onClick={() => actions.selectCategory(value)}>
            {categories[value]}
          </button>
        ))}
      </div>
      {status === 'loading' ? (
        <div className="loading" role="status">Searching…</div>
      ) : status === 'error' ? (
        <div className="error-state"><div><strong>Search could not be completed</strong><br />
          <button className="retry-button" data-retry-search onClick={actions.retry}>Try again</button>
        </div></div>
      ) : tracks.length ? (
        <TrackCollection {...collection} {...presentation} actions={bindTrackActions(tracks, presentation.trackKey, actions)} />
      ) : (
        <EmptyState title={searched ? 'No results found' : 'Search for a song, artist or video'}
          description={searched ? 'Try a different spelling or category.' : 'Press Enter to search.'} />
      )}
    </section>
  );
}
