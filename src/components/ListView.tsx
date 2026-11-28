import React, { useMemo, useState } from 'react';
import { ListsPanel } from './ListsPanel';
import { SettingsPanel } from './SettingsPanel';
import { longDate, shortDayMonth } from '../engine/dateLabels';
import { visibleDates } from '../engine/dateEdits';
import { nextFilmDate, shortFactLabel, type NextFilmDate } from '../engine/nextDate';
import type { CalDate } from '../engine/pick';
import { localTitle, type HomeRegion } from '../engine/region';
import { listDisplayName, type StoredList } from '../engine/storage';
import type { TitleRecord } from '../engine/types';

interface ListViewProps {
  /** Your list, or the sample until you build one. */
  list: StoredList;
  titles: TitleRecord[];
  homeRegion: HomeRegion;
  onHomeRegionChange: (region: HomeRegion) => void;
  onShowCard: () => void;
  /** A new list was saved in place of the old one. */
  onListBuilt: () => Promise<void>;
  /** The list was rebuilt or cleared. */
  onListChanged: () => Promise<void>;
  onInspect: (film: TitleRecord) => void;
  /** The day on the card: "next date" counts from here. */
  onScreen: CalDate;
  /** Show this day on the card. */
  onJumpTo: (date: CalDate) => void;
}

type ListTab = 'titles' | 'lists' | 'settings';

type FilmSort = 'next' | 'list' | 'title';

const FILM_SORTS: Array<{ id: FilmSort; label: string }> = [
  { id: 'next', label: 'Next date' },
  { id: 'list', label: 'List order' },
  { id: 'title', label: 'A–Z' },
];

const FILM_SORT_KEY = 'fftd.filmSort';

function readFilmSort(): FilmSort {
  try {
    const v = localStorage.getItem(FILM_SORT_KEY);
    if (FILM_SORTS.some((s) => s.id === v)) return v as FilmSort;
  } catch {
    // private mode
  }
  return 'next';
}

function writeFilmSort(sort: FilmSort): void {
  try {
    localStorage.setItem(FILM_SORT_KEY, sort);
  } catch {
    // the choice lasts for this visit only
  }
}

const byTitle = (a: TitleRecord, b: TitleRecord) =>
  a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });

export const ListView: React.FC<ListViewProps> = ({
  list,
  titles,
  homeRegion,
  onHomeRegionChange,
  onShowCard,
  onListBuilt,
  onListChanged,
  onInspect,
  onScreen,
  onJumpTo,
}) => {
  // Someone still on the bundled sample most likely came here to add their own list.
  const [tab, setTab] = useState<ListTab>(list.isBuiltin ? 'lists' : 'titles');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<FilmSort>(readFilmSort);

  const nextDates = useMemo(() => {
    const map = new Map<string, NextFilmDate | null>();
    for (const t of titles) map.set(t.id, nextFilmDate(t, onScreen, homeRegion));
    return map;
  }, [titles, onScreen, homeRegion]);

  const sortedTitles = useMemo(() => {
    if (sort === 'list') return titles;
    if (sort === 'title') return [...titles].sort(byTitle);
    // Soonest first, the card's favourite first on a shared day; films with no
    // date that counts go last, A–Z.
    return [...titles].sort((a, b) => {
      const na = nextDates.get(a.id);
      const nb = nextDates.get(b.id);
      const da = na?.daysAway ?? Infinity;
      const db = nb?.daysAway ?? Infinity;
      if (da !== db) return da - db;
      if (na && nb && na.score !== nb.score) return nb.score - na.score;
      return byTitle(a, b);
    });
  }, [titles, sort, nextDates]);

  const q = query.trim().toLowerCase();
  const shownTitles = q
    ? sortedTitles.filter((t) =>
        [t.title, t.title_pl, t.id, ...(t.directors || []), ...(t.cast || [])]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
    : sortedTitles;

  const chooseSort = (next: FilmSort) => {
    setSort(next);
    writeFilmSort(next);
  };

  const tabs: Array<{ id: ListTab; label: string }> = [
    { id: 'titles', label: `Films (${titles.length})` },
    { id: 'lists', label: list.isBuiltin ? 'Add yours' : 'Your list' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <div className="list-page">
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
                const dates = visibleDates(t.dates).length;
                const meta = [
                  localized,
                  (t.directors || []).slice(0, 2).join(', ') || null,
                  `${dates} date${dates === 1 ? '' : 's'}`,
                ].filter(Boolean);
                const next = nextDates.get(t.id);
                const onDay = next?.daysAway === 0;
                return (
                  <li key={t.id} className={`title-item ${onDay ? 'is-on-day' : ''}`}>
                    <button className="title-row" onClick={() => onInspect(t)}>
                      <span className="title-row-name">
                        {t.title}
                        {t.year && <span className="title-row-year"> {t.year}</span>}
                      </span>
                      <span className="title-row-meta">{meta.join(' · ')}</span>
                    </button>
                    {next && (
                      <button
                        className="title-next"
                        onClick={() => onJumpTo(next.date)}
                        title={`Show ${longDate(next.date)}`}
                        aria-label={`Show ${longDate(next.date)}: ${shortFactLabel(next.item)}`}
                      >
                        <span className="title-next-day">{shortDayMonth(next.date, onScreen)}</span>
                        <span className="title-next-what">{shortFactLabel(next.item)}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {tab === 'lists' && (
        <ListsPanel
          list={list}
          homeRegion={homeRegion}
          onShowCard={onShowCard}
          onListBuilt={onListBuilt}
          onListChanged={onListChanged}
        />
      )}

      {tab === 'settings' && (
        <SettingsPanel homeRegion={homeRegion} onHomeRegionChange={onHomeRegionChange} />
      )}
    </div>
  );
};
