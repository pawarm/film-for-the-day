import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ListsPanel } from './ListsPanel';
import { DownloadBackup } from './DownloadBackup';
import { indexFilmSearch, searchFilms } from '../filmSearch';
import type { BackupHistory } from '../engine/backup';
import { creditByline } from '../engine/credits';
import { localTitle, type HomeRegion } from '../engine/region';
import { COLLECTION_NAME, YOUR_LIST_LABEL, type StoredList } from '../engine/storage';
import type { TitleRecord } from '../engine/types';
import { readPref, writePref, type SuggestionFeedback } from '../prefs';
import type { WatchHistory } from '../watchHistory';

interface ListViewProps {
  visible?: boolean;
  tab: ListTab;
  onTabChange: (tab: ListTab) => void;
  /** Your list, or the collection until you build one. */
  list: StoredList;
  titles: TitleRecord[];
  seenFilms: Record<string, string>;
  feedback?: Record<string, SuggestionFeedback>;
  onRemoveFeedback?: (id: string) => void;
  watchedDays?: WatchHistory['watchedDays'];
  onHistoryRestored?: (history: BackupHistory) => void;
  onMarkUnseen: (id: string) => void;
  homeRegion: HomeRegion;
  includeCollection: boolean;
  onIncludeCollectionChange: (enabled: boolean) => void;
  onShowCard: () => void;
  /** A new list was saved. Open the card when there is no import summary to show. */
  onListBuilt: (showCard: boolean) => Promise<void>;
  /** The list was rebuilt or cleared. */
  onListChanged: () => Promise<void>;
  onInspect: (id: string, trigger: HTMLButtonElement) => void;
  onDismissWelcome?: () => void;
}

export type ListTab = 'titles' | 'lists' | 'hidden' | 'seen';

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

const titleOrder = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
const byTitle = (a: TitleRecord, b: TitleRecord) => titleOrder.compare(a.title, b.title);

export const ListView: React.FC<ListViewProps> = ({
  visible = true,
  tab,
  onTabChange,
  list,
  titles,
  seenFilms,
  feedback = {},
  onRemoveFeedback,
  watchedDays,
  onHistoryRestored,
  onMarkUnseen,
  homeRegion,
  includeCollection,
  onIncludeCollectionChange,
  onShowCard,
  onListBuilt,
  onListChanged,
  onInspect,
  onDismissWelcome,
}) => {
  const activeTabRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (visible) activeTabRef.current?.focus({ preventScroll: true });
  }, [visible, tab]);
  const tabsId = useId();
  const headingId = `${tabsId}-heading`;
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

  const hiddenFilms = Object.entries(feedback).filter(([, entry]) => entry.choice === 'dismissed');
  const history = {
    seenFilms,
    watchedDays: watchedDays ?? {},
    hiddenFilms: Object.fromEntries(hiddenFilms.map(([id, { title }]) => [id, title])),
  };
  const seenCount = Object.keys(seenFilms).length;

  const tabs: Array<{ id: ListTab; label: string }> = [
    { id: 'titles', label: `Films (${titles.length})` },
    { id: 'lists', label: list.isBuiltin ? 'Add yours' : 'Your list' },
    { id: 'hidden', label: `Hidden (${hiddenFilms.length})` },
    { id: 'seen', label: `Watched (${seenCount})` },
  ];

  const tabId = (id: ListTab) => `${tabsId}-tab-${id}`;
  const panelId = (id: ListTab) => `${tabsId}-panel-${id}`;
  const panelProps = (id: ListTab) => ({
    role: 'tabpanel',
    id: panelId(id),
    'aria-labelledby': tabId(id),
    hidden: tab !== id,
  });

  // Unhide and Remove take their own row away. Focus stays at that place in the list
  // (the next row, else the one before), or on the panel once the list is empty.
  const refocusRow = useRef<{ panel: HTMLElement; index: number } | null>(null);
  useEffect(() => {
    const pending = refocusRow.current;
    if (!pending) return;
    refocusRow.current = null;
    const actions = pending.panel.querySelectorAll<HTMLButtonElement>('[data-row-action]');
    (actions[Math.min(pending.index, actions.length - 1)] ?? pending.panel).focus();
  }, [hiddenFilms.length, seenCount]);
  const removeRow = (event: React.MouseEvent<HTMLElement>, index: number, remove: () => void) => {
    const panel = event.currentTarget.closest<HTMLElement>('[role="tabpanel"]');
    refocusRow.current = panel ? { panel, index } : null;
    remove();
  };

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
        next = (index + tabs.length - 1) % tabs.length;
        break;
      case 'ArrowRight':
        next = (index + 1) % tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const id = tabs[next].id;
    onTabChange(id);
    document.getElementById(tabId(id))?.focus();
  };

  return (
    <main className="list-page" aria-labelledby={visible ? headingId : undefined} hidden={!visible}>
      {/* The tabs come first, so they stay put while the heading under them changes. */}
      <div className="view-head">
        {visible && (
          <h1 className="sr-only" id={headingId}>
            Library
          </h1>
        )}
        <div className="view-tabs" role="tablist" aria-label="List view">
          {tabs.map((t, index) => (
            <button
              key={t.id}
              id={tabId(t.id)}
              ref={tab === t.id ? activeTabRef : undefined}
              type="button"
              role="tab"
              tabIndex={tab === t.id ? 0 : -1}
              aria-selected={tab === t.id}
              aria-controls={panelId(t.id)}
              className={`text-btn ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => onTabChange(t.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab !== 'lists' && (
          <h2 className="view-title">
            {tab === 'seen'
              ? 'Watched films'
              : tab === 'hidden'
                ? 'Hidden films'
                : list.isBuiltin
                  ? COLLECTION_NAME
                  : YOUR_LIST_LABEL}
          </h2>
        )}
      </div>

      <div {...panelProps('titles')}>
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
              <span className="search-count" role="status">
                {query.trim() &&
                  `${shownTitles.length} result${shownTitles.length === 1 ? '' : 's'}`}
              </span>
            </div>

            {onDismissWelcome && !query.trim() && (
              <aside className="library-welcome-note" aria-label="Getting started">
                <span>
                  Choose your home country in Settings or open Add yours to use your own film list.
                </span>
                <button
                  type="button"
                  className="card-link"
                  onClick={() => {
                    onDismissWelcome();
                    searchRef.current?.focus({ preventScroll: true });
                  }}
                >
                  Dismiss
                </button>
              </aside>
            )}

            {shownTitles.length === 0 ? (
              <p className="section-lede">No films match “{query}”.</p>
            ) : (
              <ul className="title-rows">
                {shownTitles.map(({ film: t, credit }) => {
                  const localized = localTitle(t.title, t.title_pl, homeRegion);
                  const byline = creditByline(t.directors);
                  const meta = [
                    localized,
                    byline,
                    credit && !byline?.split(', ').includes(credit) ? credit : null,
                    seenFilms[t.id] ? 'Watched' : null,
                  ].filter(Boolean);
                  return (
                    <li key={t.id}>
                      <button
                        className="title-row"
                        aria-haspopup="dialog"
                        onClick={(event) => onInspect(t.id, event.currentTarget)}
                      >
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
      </div>

      <div {...panelProps('hidden')} tabIndex={0}>
        {visible &&
          tab === 'hidden' &&
          (hiddenFilms.length === 0 ? (
            <p className="section-lede">
              You haven’t hidden any films. Use <strong>Hide</strong> on a film to keep it out of
              your picks.
            </p>
          ) : (
            <>
              <p className="section-lede">
                Hidden films stay out of your picks until you unhide them.
              </p>
              {list.isBuiltin && <DownloadBackup history={history} />}
              <ul className="title-rows">
                {hiddenFilms.map(([id, { title }], index) => (
                  <li key={id} className="seen-film-row">
                    <span className="title-row-name">{title}</span>
                    <button
                      type="button"
                      className="text-btn"
                      data-row-action
                      aria-label={`Unhide ${title}`}
                      onClick={(event) => removeRow(event, index, () => onRemoveFeedback?.(id))}
                    >
                      Unhide
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ))}
      </div>

      <div {...panelProps('seen')} tabIndex={0}>
        {visible && tab === 'seen' && (
          <>
            {list.isBuiltin && (seenCount > 0 || hiddenFilms.length > 0) && (
              <DownloadBackup history={history} />
            )}
            {seenCount === 0 ? (
              <p className="section-lede">You haven’t marked any films as watched.</p>
            ) : (
              <ul className="title-rows">
                {Object.entries(seenFilms).map(([id, title], index) => (
                  <li key={id} className="seen-film-row">
                    <button
                      className="seen-title title-row-name"
                      aria-haspopup="dialog"
                      onClick={(event) => onInspect(id, event.currentTarget)}
                    >
                      {title}
                    </button>
                    <button
                      type="button"
                      className="text-btn"
                      data-row-action
                      onClick={(event) => removeRow(event, index, () => onMarkUnseen(id))}
                      aria-label={`Remove ${title} from Watched`}
                    >
                      Remove from Watched
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <div {...panelProps('lists')} tabIndex={0}>
        <ListsPanel
          list={list}
          history={history}
          onHistoryRestored={onHistoryRestored}
          homeRegion={homeRegion}
          includeCollection={includeCollection}
          onIncludeCollectionChange={onIncludeCollectionChange}
          onShowCard={onShowCard}
          onListBuilt={async (showCard) => {
            await onListBuilt(showCard);
            if (showCard) {
              onTabChange('titles');
              setQuery('');
            }
          }}
          onListChanged={onListChanged}
        />
      </div>
    </main>
  );
};
