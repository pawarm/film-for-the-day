import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { DayStrip } from './components/DayStrip';
import { FilmDetailModal } from './components/FilmDetailModal';
import { TitleCard } from './components/TitleCard';
import {
  addDays,
  collect,
  diffDays,
  exactMatchIndex,
  findNextMatch,
  formatIsoDate,
  MONTHS,
  parseIsoDateString,
  todayCalDate,
  WEEKDAYS,
  weekdayMon0,
} from './engine/pick';
import type { CalDate } from './engine/pick';
import {
  addUserDate,
  applyDateEdits,
  hideDate,
  showDate,
  type ListDateEdits,
} from './engine/dateEdits';
import {
  readHomeRegion,
  writeHomeRegion,
  type HomeRegion,
} from './engine/region';
import {
  getBuiltinSampleList,
  listDisplayName,
  loadAllLists,
  loadDateEdits,
  saveDateEdits,
} from './engine/storage';
import type { StoredList } from './engine/storage';
import type { DateEntry, TitleRecord } from './engine/types';
import { hasExtras } from './cardContent';
import { withoutSeries } from './engine/titleTypes';
import {
  buildShareSearch,
  parseShareSearch,
  replaceShareSearch,
  shareHref,
} from './urlState';
import { withViewTransition } from './viewTransition';

// The list page carries the list builder (CSV parsing, Wikidata, TMDB): load it
// only when someone opens it, so the title card starts quicker.
const ListView = lazy(() =>
  import('./components/ListView').then((m) => ({ default: m.ListView }))
);

type View = 'card' | 'list';

function shortDate(d: CalDate): string {
  const weekday = WEEKDAYS[weekdayMon0(d)].slice(0, 3);
  return `${weekday} ${d.day} ${MONTHS[d.month].slice(0, 3)} ${d.year}`;
}

/** How far the day on screen is from today, e.g. "in 8 days". */
function relativeDay(daysFromToday: number): string {
  if (daysFromToday === 1) return 'tomorrow';
  if (daysFromToday === -1) return 'yesterday';
  return daysFromToday > 0 ? `in ${daysFromToday} days` : `${-daysFromToday} days ago`;
}

const ACTIVE_LIST_KEY = 'fftd.activeList';
const SHOW_EXTRAS_KEY = 'fftd.showExtras';

function readSetting(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode or storage disabled: the setting lasts for this visit only
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export const App: React.FC = () => {
  const [bootShare] = useState(() => parseShareSearch(window.location.search));
  const [lists, setLists] = useState<StoredList[]>(() => [getBuiltinSampleList()]);
  const [activeListName, setActiveListName] = useState<string>(
    () => bootShare.list ?? readSetting(ACTIVE_LIST_KEY) ?? 'sample'
  );
  const [listsLoaded, setListsLoaded] = useState(false);
  const [showExtras, setShowExtras] = useState(() => readSetting(SHOW_EXTRAS_KEY) !== 'no');
  const [view, setView] = useState<View>('card');
  const [selectedDate, setSelectedDate] = useState<CalDate>(
    () => bootShare.date ?? todayCalDate()
  );
  const [inspectedFilm, setInspectedFilm] = useState<TitleRecord | null>(null);
  const [homeRegion, setHomeRegion] = useState<HomeRegion>(() => readHomeRegion());
  const [dateEdits, setDateEdits] = useState<ListDateEdits>({});

  const selectHomeRegion = useCallback((region: HomeRegion) => {
    writeHomeRegion(region);
    setHomeRegion(region);
  }, []);

  const selectList = useCallback((name: string) => {
    setActiveListName(name);
    writeSetting(ACTIVE_LIST_KEY, name);
  }, []);

  const refreshLists = useCallback(async () => {
    const loaded = await loadAllLists();
    setLists(loaded);
    setListsLoaded(true);
    // A list in the URL is an explicit choice; don't override it with the watchlist default.
    if (
      bootShare.list === null &&
      readSetting(ACTIVE_LIST_KEY) === null &&
      loaded.some((l) => l.name === 'watchlist')
    ) {
      selectList('watchlist');
    }
  }, [bootShare.list, selectList]);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  const activeList = useMemo(
    () => lists.find((l) => l.name === activeListName) || lists[0],
    [lists, activeListName]
  );

  useEffect(() => {
    if (!listsLoaded) return;
    if (!lists.some((l) => l.name === activeListName)) {
      selectList(lists[0]?.name ?? 'sample');
    }
  }, [listsLoaded, lists, activeListName, selectList]);

  useEffect(() => {
    replaceShareSearch(window.location, window.history, buildShareSearch(selectedDate, activeListName));
  }, [selectedDate, activeListName]);

  // The remembered list lives in IndexedDB; until it loads, show no card rather than the sample's.
  const waitingForList = !listsLoaded && activeList?.name !== activeListName;

  useEffect(() => {
    let cancelled = false;
    setDateEdits({});
    void loadDateEdits(activeListName).then((edits) => {
      if (!cancelled) setDateEdits(edits);
    });
    return () => {
      cancelled = true;
    };
  }, [activeListName]);

  const persistDateEdits = useCallback(
    (next: ListDateEdits) => {
      setDateEdits(next);
      void saveDateEdits(activeListName, next);
    },
    [activeListName]
  );

  // Films only: lists built before series were left out may still hold some.
  const titles = useMemo(
    () => applyDateEdits(withoutSeries(activeList?.dataset?.titles || []).films, dateEdits),
    [activeList, dateEdits]
  );

  const titleById = useMemo(() => {
    const map = new Map<string, TitleRecord>();
    for (const t of titles) {
      map.set(t.id, t);
    }
    return map;
  }, [titles]);

  const picks = useMemo(
    () => collect(titles, selectedDate, undefined, homeRegion),
    [titles, selectedDate, homeRegion]
  );

  const hasMatch = useMemo(() => exactMatchIndex(titles, homeRegion), [titles, homeRegion]);

  const nextMatch = useMemo(
    () => (picks.length === 0 ? findNextMatch(titles, selectedDate, 366, homeRegion) : null),
    [picks, titles, selectedDate, homeRegion]
  );

  const shiftDay = useCallback((delta: number) => {
    setSelectedDate((d) => addDays(d, delta));
  }, []);

  const modalOpen = inspectedFilm !== null;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (view !== 'card') {
        if (e.key === 'Escape') setView('card');
        return;
      }
      if (e.key === 'ArrowLeft') shiftDay(-1);
      if (e.key === 'ArrowRight') shiftDay(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, modalOpen, shiftDay]);

  const handleJumpTo = (date: CalDate) => {
    setSelectedDate(date);
    setView('card');
  };

  const handleHideDate = (titleId: string, item: DateEntry) => {
    persistDateEdits(hideDate(dateEdits, titleId, item));
  };

  const handleShowDate = (titleId: string, item: DateEntry) => {
    persistDateEdits(showDate(dateEdits, titleId, item));
  };

  const handleAddDate = (titleId: string, item: DateEntry) => {
    persistDateEdits(addUserDate(dateEdits, titleId, item));
  };

  useEffect(() => {
    setInspectedFilm((current) => {
      if (!current) return current;
      return titleById.get(current.id) ?? current;
    });
  }, [titleById]);

  const toggleExtras = () => {
    withViewTransition('extras', () => {
      setShowExtras((shown) => {
        writeSetting(SHOW_EXTRAS_KEY, shown ? 'no' : 'yes');
        return !shown;
      });
    });
  };

  const applyPickedDate = (value: string) => {
    try {
      setSelectedDate(parseIsoDateString(value));
    } catch {
      // ignore a cleared or partial date
    }
  };

  const iso = formatIsoDate(selectedDate);
  const today = todayCalDate();
  const daysFromToday = diffDays(selectedDate, today);
  const isToday = daysFromToday === 0;
  const listLabel = waitingForList
    ? ''
    : activeList?.isBuiltin
    ? `${listDisplayName(activeList)} · add yours`
    : activeList?.name;

  return (
    <div className={`app-shell ${view === 'card' ? 'is-card' : ''}`}>
      <header className="topbar">
        {view === 'card' ? (
          <div className="topbar-date">
            <label className="date-picker-hit">
              <span className="text-btn is-strong" aria-hidden="true">
                {shortDate(selectedDate)}
              </span>
              <input
                className="date-input"
                type="date"
                value={iso}
                aria-label={`Choose a date, currently ${shortDate(selectedDate)}`}
                onInput={(e) => applyPickedDate(e.currentTarget.value)}
                onChange={(e) => {
                  applyPickedDate(e.currentTarget.value);
                  e.currentTarget.blur();
                }}
              />
            </label>
            {!isToday && <span className="date-relative">{relativeDay(daysFromToday)}</span>}
          </div>
        ) : (
          <button className="text-btn is-strong" onClick={() => setView('card')}>
            ← {shortDate(selectedDate)}
          </button>
        )}
        <button
          className={`text-btn ${view === 'list' ? 'is-active' : ''}`}
          onClick={() => setView(view === 'list' ? 'card' : 'list')}
          title="Films, lists and settings"
        >
          {listLabel}
        </button>
      </header>

      {view === 'card' && !waitingForList && (
        <>
          <DayStrip
            selectedDate={selectedDate}
            today={today}
            active={!isToday}
            hasMatch={hasMatch}
            onSelect={setSelectedDate}
          />
          <TitleCard
            key={`${activeList?.name}|${iso}|${homeRegion}`}
            picks={picks}
            next={nextMatch}
            selectedDate={selectedDate}
            isToday={isToday}
            showExtras={showExtras}
            homeRegion={homeRegion}
            shareUrl={shareHref(window.location, selectedDate, activeListName)}
            onShiftDay={shiftDay}
            onJumpTo={setSelectedDate}
            onInspect={(id) => setInspectedFilm(titleById.get(id) || null)}
          />
          <nav className="day-nav" aria-label="Change day">
            {isToday ? (
              <span />
            ) : (
              <button className="text-btn" onClick={() => setSelectedDate(todayCalDate())}>
                Back to today
              </button>
            )}
            <div className="day-nav-arrows">
              {hasExtras(picks) && (
                <button className="text-btn day-nav-toggle" onClick={toggleExtras}>
                  {showExtras ? 'Hide extras' : 'Show extras'}
                </button>
              )}
              <button className="day-arrow" onClick={() => shiftDay(-1)} aria-label="Previous day">
                ←
              </button>
              <button className="day-arrow" onClick={() => shiftDay(1)} aria-label="Next day">
                →
              </button>
            </div>
          </nav>
        </>
      )}

      {view === 'list' && activeList && (
        <Suspense fallback={null}>
          <ListView
            lists={lists}
            activeList={activeList}
            titles={titles}
            homeRegion={homeRegion}
            onHomeRegionChange={selectHomeRegion}
            onSelectList={(name) => {
              selectList(name);
              setView('card');
            }}
            onListsChanged={refreshLists}
            onInspect={setInspectedFilm}
            onScreen={selectedDate}
            onJumpTo={handleJumpTo}
          />
        </Suspense>
      )}

      <FilmDetailModal
        film={inspectedFilm}
        homeRegion={homeRegion}
        defaultIso={iso}
        onClose={() => setInspectedFilm(null)}
        onJumpTo={handleJumpTo}
        onHideDate={handleHideDate}
        onShowDate={handleShowDate}
        onAddDate={handleAddDate}
      />
    </div>
  );
};
