import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ListsPanel } from './ListsPanel';
import { longDate, shortDayMonth } from '../engine/dateLabels';
import { shownDateCount } from '../engine/dateSheet';
import {
  compareNextFilmDates,
  nextFilmDate,
  shortFactLabel,
  type NextFilmDate,
} from '../engine/nextDate';
import { type CalDate, diffDays } from '../engine/calendar';
import { creditByline } from '../engine/credits';
import { localTitle, type HomeRegion } from '../engine/region';
import { listDisplayName, type StoredList } from '../engine/storage';
import type { TitleRecord } from '../engine/types';
import { readPref, writePref } from '../prefs';

interface ListViewProps {
  /** Your list, or the sample until you build one. */
  list: StoredList;
  titles: TitleRecord[];
  homeRegion: HomeRegion;
  onShowCard: () => void;
  /** A new list was saved. Open the card when there is no import summary to show. */
  onListBuilt: (showCard: boolean) => Promise<void>;
  /** The list was rebuilt or cleared. */
  onListChanged: () => Promise<void>;
  onInspect: (film: TitleRecord) => void;
  /** The day on the card: "next date" counts from here. */
  onScreen: CalDate;
  today: CalDate;
  /** Show this film on its day. */
  onJumpTo: (date: CalDate, filmId: string) => void;
}

type ListTab = 'titles' | 'lists';

type FilmSort = 'next' | 'list' | 'title';

const FILM_SORTS: Array<{ id: FilmSort; label: string }> = [
  { id: 'next', label: 'Next date' },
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
  return FILM_SORTS.some((s) => s.id === v) ? (v as FilmSort) : 'next';
}

const byTitle = (a: TitleRecord, b: TitleRecord) =>
  a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });

export const ListView: React.FC<ListViewProps> = ({
  list,
  titles,
  homeRegion,
  onShowCard,
  onListBuilt,
  onListChanged,
  onInspect,
  onScreen,
  today,
  onJumpTo,
}) => {
  // Someone still on the bundled sample most likely came here to add their own list.
  const [tab, setTab] = useState<ListTab>(list.isBuiltin ? 'lists' : 'titles');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<FilmSort>(readFilmSort);
  const narrowSearch = useNarrowSearch();
  const searchRef = useRef<HTMLInputElement>(null);

  const nextDates = useMemo(() => {
    const map = new Map<string, NextFilmDate | null>();
    for (const t of titles) map.set(t.id, nextFilmDate(t, onScreen, homeRegion));
    return map;
  }, [titles, onScreen, homeRegion]);

  const sortedTitles = useMemo(() => {
    if (sort === 'list') return titles;
    if (sort === 'title') return [...titles].sort(byTitle);
    // Soonest next date first, then strongest; films with no date that counts
    // go last, A–Z.
    return [...titles].sort((a, b) => {
      const byNext = compareNextFilmDates(nextDates.get(a.id) ?? null, nextDates.get(b.id) ?? null);
      return byNext !== 0 ? byNext : byTitle(a, b);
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
    writePref('filmSort', next);
  };

  const tabs: Array<{ id: ListTab; label: string }> = [
    { id: 'titles', label: `Films (${titles.length})` },
    { id: 'lists', label: list.isBuiltin ? 'Add yours' : 'Your list' },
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
                // Rows the sheet shows for this home: kept dates, folded premieres, hidden rows left out.
                const dates = shownDateCount(t, onScreen, homeRegion);
                const meta = [
                  localized,
                  creditByline(t.directors),
                  `${dates} date${dates === 1 ? '' : 's'}`,
                ].filter(Boolean);
                const next = nextDates.get(t.id);
                const future = !!next && diffDays(next.date, today) > 0;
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
                        disabled={future}
                        onClick={() => onJumpTo(next.date, t.id)}
                        title={`${future ? '' : 'Show '}${longDate(next.date)}`}
                        aria-label={`${future ? '' : 'Show '}${longDate(next.date)}: ${shortFactLabel(next.item)}`}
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
    </div>
  );
};
