import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ListsPanel } from './ListsPanel';
import { indexFilmSearch, searchFilms } from '../filmSearch';
import { shownDateCount } from '../engine/dateSheet';
import type { CalDate } from '../engine/calendar';
import { creditByline } from '../engine/credits';
import { localTitle, type HomeRegion } from '../engine/region';
import { listDisplayName, type StoredList } from '../engine/storage';
import type { TitleRecord } from '../engine/types';
import { readPref, writePref } from '../prefs';

interface ListViewProps {
  visible?: boolean;
  /** Your list, or the sample until you build one. */
  list: StoredList;
  titles: TitleRecord[];
  seenFilms: Record<string, string>;
  onMarkUnseen: (id: string) => void;
  homeRegion: HomeRegion;
  includeSample: boolean;
  onIncludeSampleChange: (enabled: boolean) => void;
  onShowCard: () => void;
  /** A new list was saved. Open the card when there is no import summary to show. */
  onListBuilt: (showCard: boolean) => Promise<void>;
  /** The list was rebuilt or cleared. */
  onListChanged: () => Promise<void>;
  onInspect: (film: TitleRecord) => void;
  onScreen: CalDate;
}

type ListTab = 'titles' | 'lists' | 'seen';

type FilmSort = 'list' | 'title';

const FILM_SORTS: Array<{ id: FilmSort; label: string }> = [
  { id: 'list', label: 'List order' },
  { id: 'title', label: 'A–Z' },
];

/** Wide enough for the full placeholder. Narrower, a shorter one has to fit. */
const NARROW_SEARCH = '(max-width: 23rem)';

function useNarrowSearch(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(NARROW_SEARCH);
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return narrow;
}

function searchPlaceholder(homeRegion: HomeRegion, narrow: boolean): string {
  if (narrow) return 'Title, director or cast';
  return homeRegion === 'PL'
    ? 'Search by title, local title, director or cast'
    : 'Search by title, director or cast';
}

function readFilmSort(): FilmSort {
  const v = readPref('filmSort');
  return v === 'title' ? 'title' : 'list';
}

const byTitle = (a: TitleRecord, b: TitleRecord) =>
  a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });

export const ListView: React.FC<ListViewProps> = ({
  visible = true,
  list,
  titles,
  seenFilms,
  onMarkUnseen,
  homeRegion,
  includeSample,
  onIncludeSampleChange,
  onShowCard,
  onListBuilt,
  onListChanged,
  onInspect,
  onScreen,
}) => {
  // Someone still on the bundled sample most likely came here to add their own list.
  const [tab, setTab] = useState<ListTab>(list.isBuiltin ? 'lists' : 'titles');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<FilmSort>(readFilmSort);
  const narrowSearch = useNarrowSearch();
  const searchRef = useRef<HTMLInputElement>(null);

  const sortedTitles = useMemo(
    () => (sort === 'title' ? [...titles].sort(byTitle) : titles),
    [titles, sort]
  );

  const searchIndex = useMemo(() => indexFilmSearch(sortedTitles), [sortedTitles]);
  const shownTitles = useMemo(() => searchFilms(searchIndex, query), [searchIndex, query]);

  const chooseSort = (next: FilmSort) => {
    setSort(next);
    writePref('filmSort', next);
  };

  const tabs: Array<{ id: ListTab; label: string }> = [
    { id: 'titles', label: `Films (${titles.length})` },
    { id: 'lists', label: list.isBuiltin ? 'Add yours' : 'Your list' },
    { id: 'seen', label: `Seen (${Object.keys(seenFilms).length})` },
  ];

  return (
    <div className="list-page" hidden={!visible}>
      <div className="view-head">
        <h2 className="view-title">{listDisplayName(list)}</h2>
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

      {visible && tab === 'titles' && (
        <>
          <div className="title-search-field">
            <input
              ref={searchRef}
              type="search"
              className={`title-search${query ? ' has-clear' : ''}`}
              aria-label="Search films"
              placeholder={searchPlaceholder(homeRegion, narrowSearch)}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="title-search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
              >
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <path
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    d="M4 4l8 8M12 4l-8 8"
                  />
                </svg>
              </button>
            )}
          </div>
          <div className="title-sort" role="group" aria-label="Sort films">
            <span className="title-sort-label">Sort</span>
            {FILM_SORTS.map((s) => (
              <button
                key={s.id}
                className={`text-btn ${sort === s.id ? 'is-active' : ''}`}
                aria-pressed={sort === s.id}
                onClick={() => chooseSort(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>

          {shownTitles.length === 0 ? (
            <p className="section-lede">No films match “{query}”.</p>
          ) : (
            <ul className="title-rows">
              {shownTitles.map((t) => {
                const localized = localTitle(t.title, t.title_pl, homeRegion);
                // Count applicable dates, with corroborating premieres grouped.
                const dates = shownDateCount(t, onScreen, homeRegion);
                const meta = [
                  localized,
                  creditByline(t.directors),
                  `${dates} date${dates === 1 ? '' : 's'}`,
                  seenFilms[t.id] ? 'Seen' : null,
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

      {visible && tab === 'seen' && (
        Object.keys(seenFilms).length === 0 ? (
          <p className="section-lede">You haven’t marked any films as seen.</p>
        ) : (
          <ul className="title-rows">
            {Object.entries(seenFilms).map(([id, title]) => (
              <li key={id} className="seen-film-row">
                <span className="title-row-name">{title}</span>
                <button type="button" className="text-btn" onClick={() => onMarkUnseen(id)} aria-label={`Mark ${title} as unseen`}>
                  Mark as unseen
                </button>
              </li>
            ))}
          </ul>
        )
      )}

      <div hidden={tab !== 'lists'}>
        <ListsPanel
          list={list}
          homeRegion={homeRegion}
          includeSample={includeSample}
          onIncludeSampleChange={onIncludeSampleChange}
          onShowCard={onShowCard}
          onListBuilt={async (showCard) => {
            await onListBuilt(showCard);
            if (showCard) {
              setTab('titles');
              setQuery('');
            }
          }}
          onListChanged={onListChanged}
        />
      </div>
    </div>
  );
};
