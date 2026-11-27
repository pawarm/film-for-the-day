import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { ImportBuildPanel } from './ImportBuildPanel';
import { visibleDates } from '../engine/dateEdits';
import { localTitle, type HomeRegion } from '../engine/region';
import type { StoredList } from '../engine/storage';
import type { TitleRecord } from '../engine/types';

interface ListViewProps {
  lists: StoredList[];
  activeList: StoredList;
  titles: TitleRecord[];
  homeRegion: HomeRegion;
  onHomeRegionChange: (region: HomeRegion) => void;
  onSelectList: (name: string) => void;
  onListsChanged: () => Promise<void>;
  onInspect: (film: TitleRecord) => void;
}

type ListTab = 'titles' | 'import';

export const ListView: React.FC<ListViewProps> = ({
  lists,
  activeList,
  titles,
  homeRegion,
  onHomeRegionChange,
  onSelectList,
  onListsChanged,
  onInspect,
}) => {
  // Someone still on the bundled sample most likely came here to add their own list.
  const [tab, setTab] = useState<ListTab>(activeList.isBuiltin ? 'import' : 'titles');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const shownTitles = q
    ? titles.filter((t) =>
        [t.title, t.title_pl, t.id, ...(t.directors || []), ...(t.cast || [])]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
    : titles;

  return (
    <div>
      <div className="view-head">
        <h2 className="view-title">{activeList.name}</h2>
        <div className="view-tabs">
          <button
            className={`text-btn ${tab === 'titles' ? 'is-active' : ''}`}
            onClick={() => setTab('titles')}
          >
            Titles ({titles.length})
          </button>
          <button
            className={`text-btn ${tab === 'import' ? 'is-active' : ''}`}
            onClick={() => setTab('import')}
          >
            Lists &amp; import ({lists.length})
          </button>
        </div>
      </div>

      {tab === 'titles' && (
        <>
          <div className="filter-bar">
            <div className="filter-search">
              <Search size={15} style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder={
                  homeRegion === 'PL'
                    ? 'Search titles, directors, cast, or local title…'
                    : 'Search titles, directors, or cast…'
                }
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="catalogue-grid">
            {shownTitles.map((t) => {
              const localized = localTitle(t.title, t.title_pl, homeRegion);
              return (
              <button
                key={t.id}
                className="film-card catalogue-card"
                onClick={() => onInspect(t)}
              >
                <div className="catalogue-card-head">
                  <div>
                    <h3 className="film-title">
                      {t.title}{' '}
                      {t.year && <span className="film-year">({t.year})</span>}
                    </h3>
                    {localized && (
                      <div className="film-subtitle-pl">{localized}</div>
                    )}
                  </div>
                  <span className="badge badge-score">
                    {visibleDates(t.dates).length} dates
                  </span>
                </div>
                <div className="catalogue-card-credits">
                  {(t.directors || []).length > 0 && (
                    <div>Dir: {(t.directors || []).join(', ')}</div>
                  )}
                  {(t.cast || []).length > 0 && (
                    <div>Cast: {(t.cast || []).slice(0, 3).join(', ')}</div>
                  )}
                </div>
              </button>
              );
            })}
          </div>
        </>
      )}

      {tab === 'import' && (
        <ImportBuildPanel
          lists={lists}
          activeListName={activeList.name}
          homeRegion={homeRegion}
          onHomeRegionChange={onHomeRegionChange}
          onSelectList={onSelectList}
          onListsChanged={onListsChanged}
        />
      )}
    </div>
  );
};
