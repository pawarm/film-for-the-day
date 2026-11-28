import React, { useState } from 'react';
import { ListsPanel } from './ListsPanel';
import { SettingsPanel } from './SettingsPanel';
import { visibleDates } from '../engine/dateEdits';
import { localTitle, type HomeRegion } from '../engine/region';
import { listDisplayName, type StoredList } from '../engine/storage';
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

type ListTab = 'titles' | 'lists' | 'settings';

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
  const [tab, setTab] = useState<ListTab>(activeList.isBuiltin ? 'lists' : 'titles');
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

  const tabs: Array<{ id: ListTab; label: string }> = [
    { id: 'titles', label: `Films (${titles.length})` },
    { id: 'lists', label: `Lists (${lists.length})` },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <div className="list-page">
      <div className="view-head">
        <h2 className="view-title">{listDisplayName(activeList)}</h2>
        <div className="view-tabs" role="tablist" aria-label="List view">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              className={`text-btn ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'titles' && (
        <>
          <input
            type="search"
            className="title-search"
            aria-label="Search films"
            placeholder={
              homeRegion === 'PL'
                ? 'Search by title, local title, director or cast'
                : 'Search by title, director or cast'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          {shownTitles.length === 0 ? (
            <p className="section-lede">No films match “{query}”.</p>
          ) : (
            <ul className="title-rows">
              {shownTitles.map((t) => {
                const localized = localTitle(t.title, t.title_pl, homeRegion);
                const dates = visibleDates(t.dates).length;
                const meta = [
                  localized,
                  (t.directors || []).slice(0, 2).join(', ') || null,
                  `${dates} date${dates === 1 ? '' : 's'}`,
                ].filter(Boolean);
                return (
                  <li key={t.id}>
                    <button className="title-row" onClick={() => onInspect(t)}>
                      <span className="title-row-name">
                        {t.title}
                        {t.year && <span className="title-row-year"> {t.year}</span>}
                      </span>
                      <span className="title-row-meta">{meta.join(' · ')}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {tab === 'lists' && (
        <ListsPanel
          lists={lists}
          activeListName={activeList.name}
          homeRegion={homeRegion}
          onSelectList={onSelectList}
          onListsChanged={onListsChanged}
        />
      )}

      {tab === 'settings' && (
        <SettingsPanel homeRegion={homeRegion} onHomeRegionChange={onHomeRegionChange} />
      )}
    </div>
  );
};
