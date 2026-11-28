import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DayStrip } from './components/DayStrip';
import { FilmDetailModal } from './components/FilmDetailModal';
import { CardSkeleton, TitleCard } from './components/TitleCard';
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
import { fallbackList, listFingerprint, resolveLinkedList } from './linkedList';
import { loadSharedFilm, sharedFilmPicks } from './sharedFilm';

// The list page carries the list builder (CSV parsing, Wikidata, TMDB): load it
// only when someone opens it, so the title card starts quicker.
const ListView = lazy(() =>
  import('./components/ListView').then((m) => ({ default: m.ListView }))
);

type View = 'card' | 'list';

/** A link named a list this browser doesn't have: said once, on the day it opened. */
interface LinkNotice {
  /** The list the link meant. */
  missing: string;
  /** Shown only on this day and list; moving on retires it. */
  iso: string;
  list: string;
}

/** The film from a link whose list isn't here, fetched on its own. */
interface SharedFilm {
  status: 'loading' | 'ready';
  /** The day the link opened on; leaving it leaves the shared film. */
  iso: string;
  /** The list the link came from, for the notice. */
  from: string;
  /** What's known so far; while loading it fills in part by part. */
  film: TitleRecord | null;
  /** Parts still on their way, drawn as placeholder lines. */
  pending: { credits: boolean; facts: boolean };
}

const NOTHING_PENDING = { credits: false, facts: false };

function fingerprintOf(list: StoredList): string {
  return listFingerprint(list.dataset?.titles ?? list.titles);
}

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
  /** The day the page opened on: the link's film leads only there. */
  const [bootIso] = useState(() => formatIsoDate(bootShare.date ?? todayCalDate()));
  const [inspectedFilm, setInspectedFilm] = useState<TitleRecord | null>(null);
  const [homeRegion, setHomeRegion] = useState<HomeRegion>(() => readHomeRegion());
  const [dateEdits, setDateEdits] = useState<ListDateEdits>({});
  const [linkNotice, setLinkNotice] = useState<LinkNotice | null>(null);
  /** A link's date that isn't a real day; said on the day shown instead, until you move on. */
  const [unreadDate, setUnreadDate] = useState<string | null>(() => bootShare.unreadDate ?? null);
  const [shared, setShared] = useState<SharedFilm | null>(null);
  const linkResolved = useRef(false);

  const selectHomeRegion = useCallback((region: HomeRegion) => {
    writeHomeRegion(region);
    setHomeRegion(region);
  }, []);

  /** An explicit choice: the only place the active list is remembered. */
  const selectList = useCallback((name: string) => {
    setActiveListName(name);
    writeSetting(ACTIVE_LIST_KEY, name);
    setLinkNotice(null);
    setShared(null);
  }, []);

  const sharedAbort = useRef<AbortController | null>(null);

  const openSharedFilm = useCallback((id: string, iso: string, from: string) => {
    const controller = new AbortController();
    sharedAbort.current = controller;
    setShared({ status: 'loading', iso, from, film: null, pending: { credits: true, facts: true } });
    // Moved on while it loaded (another day, your own list): leave it.
    const stillHere = (current: SharedFilm | null): current is SharedFilm =>
      current !== null && current.iso === iso && current.status === 'loading';
    loadSharedFilm(
      id,
      ({ film, pending }) =>
        setShared((current) => (stillHere(current) ? { ...current, film, pending } : current)),
      controller.signal
    )
      .catch(() => null)
      .then((film) =>
        setShared((current) =>
          stillHere(current) ? { ...current, status: 'ready', film, pending: NOTHING_PENDING } : current
        )
      );
  }, []);

  // Leaving the shared film stops fetching it.
  useEffect(() => {
    if (!shared) sharedAbort.current?.abort();
  }, [shared]);

  const refreshLists = useCallback(async () => {
    const loaded = await loadAllLists();
    if (!linkResolved.current) {
      // Once, on opening: the link's list counts only if this browser has it with the
      // same films. A fallback is for this visit and never replaces your own choice.
      linkResolved.current = true;
      const onHand = loaded.map((l) => ({ name: l.name, fingerprint: fingerprintOf(l) }));
      const choice = resolveLinkedList(bootShare, onHand, readSetting(ACTIVE_LIST_KEY));
      setActiveListName(choice.name);
      if (choice.missing) {
        if (bootShare.film) openSharedFilm(bootShare.film, bootIso, choice.missing);
        else setLinkNotice({ missing: choice.missing, iso: bootIso, list: choice.name });
      }
    }
    setLists(loaded);
    setListsLoaded(true);
  }, [bootShare, bootIso, openSharedFilm]);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  const activeList = useMemo(
    () => lists.find((l) => l.name === activeListName) || lists[0],
    [lists, activeListName]
  );

  const fingerprints = useMemo(
    () => new Map(lists.map((l) => [l.name, fingerprintOf(l)])),
    [lists]
  );

  // The list in use went away (deleted elsewhere): show your own, without saving that.
  useEffect(() => {
    if (!listsLoaded) return;
    if (!lists.some((l) => l.name === activeListName)) {
      const onHand = lists.map((l) => ({ name: l.name, fingerprint: '' }));
      setActiveListName(fallbackList(onHand, readSetting(ACTIVE_LIST_KEY)));
    }
  }, [listsLoaded, lists, activeListName]);

  const iso = formatIsoDate(selectedDate);
  /** A shared film shows only on the day its link opened. */
  const sharedHere = shared !== null && shared.iso === iso ? shared : null;

  // Leaving the shared day leaves the shared film for good.
  useEffect(() => {
    if (shared && shared.iso !== iso) setShared(null);
  }, [shared, iso]);

  // Likewise the note about a link's unreadable date.
  useEffect(() => {
    if (unreadDate && iso !== bootIso) setUnreadDate(null);
  }, [unreadDate, iso, bootIso]);

  // The address bar follows the day and list, once the link has been read. While a
  // shared film shows, it keeps the link as it came, so a reload opens it again.
  useEffect(() => {
    if (!listsLoaded || sharedHere) return;
    replaceShareSearch(
      window.location,
      window.history,
      buildShareSearch(selectedDate, activeListName, {
        fingerprint: fingerprints.get(activeListName),
      })
    );
  }, [listsLoaded, sharedHere, selectedDate, activeListName, fingerprints]);

  // Lists live in IndexedDB; until they load (and the link is read), show no card.
  const waitingForList = !listsLoaded;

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

  const sharedPicks = useMemo(
    () => (sharedHere?.film ? sharedFilmPicks(sharedHere.film, selectedDate, homeRegion) : []),
    [sharedHere, selectedDate, homeRegion]
  );
  /** The shared film has arrived and has something on this day: it takes the card. */
  /** The shared film has something on this day (so far): it takes the card. */
  const showingShared = sharedPicks.length > 0;
  const sharedLoading = sharedHere?.status === 'loading';
  const cardPicks = showingShared ? sharedPicks : picks;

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

  const today = todayCalDate();
  const daysFromToday = diffDays(selectedDate, today);
  const isToday = daysFromToday === 0;
  const yourList = activeList?.isBuiltin ? 'the sample list' : `your “${activeList ? listDisplayName(activeList) : activeListName}”`;
  const notMissing = (from: string) =>
    `This link is for someone's “${from}” list, which lives in their browser. Showing ${yourList} instead.`;
  let notice: { text: string; action: string; onAction: () => void } | null = null;
  if (sharedLoading && !sharedHere?.film) {
    notice = {
      text: 'Loading the film someone shared with you…',
      action: 'Show your list',
      onAction: () => setShared(null),
    };
  } else if (showingShared && sharedHere) {
    notice = {
      text: `Shared with you from someone's “${sharedHere.from}” list.`,
      action: 'Show your list',
      onAction: () => setShared(null),
    };
  } else if (sharedHere) {
    // The film couldn't be fetched, or has nothing on this day.
    notice = { text: notMissing(sharedHere.from), action: 'Dismiss', onAction: () => setShared(null) };
  } else if (linkNotice && linkNotice.iso === iso && linkNotice.list === activeListName) {
    notice = { text: notMissing(linkNotice.missing), action: 'Dismiss', onAction: () => setLinkNotice(null) };
  } else if (unreadDate && iso === bootIso) {
    notice = {
      text: `This link's date, “${unreadDate}”, isn't a day on the calendar. Showing today instead.`,
      action: 'Dismiss',
      onAction: () => setUnreadDate(null),
    };
  }

  /** Copy link: this day, list and lead film; a shared film passes on its own link as it came. */
  const shareUrlFor = (filmId: string | null) =>
    sharedHere
      ? window.location.href
      : shareHref(window.location, selectedDate, activeListName, {
          fingerprint: fingerprints.get(activeListName),
          film: filmId,
        });

  const listLabel = waitingForList
    ? ''
    : activeList?.isBuiltin
    ? `${listDisplayName(activeList)} · add yours`
    : activeList && listDisplayName(activeList);

  return (
    <div
      className={`app-shell ${view === 'card' ? 'is-card' : ''} ${
        view === 'card' && notice && !waitingForList ? 'has-notice' : ''
      }`}
    >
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
          {notice && (
            <p className="link-notice" role="status">
              <span>{notice.text}</span>
              <button className="text-btn" onClick={notice.onAction}>
                {notice.action}
              </button>
            </p>
          )}
          {sharedLoading && !showingShared ? (
            // Nothing for the day yet: the title once known, placeholders for the rest.
            <CardSkeleton title={sharedHere?.film?.title} year={sharedHere?.film?.year} />
          ) : (
            <TitleCard
              key={`${showingShared ? 'shared' : activeList?.name}|${iso}|${homeRegion}`}
              picks={cardPicks}
              next={showingShared ? null : nextMatch}
              selectedDate={selectedDate}
              isToday={isToday}
              showExtras={showExtras}
              homeRegion={homeRegion}
              leadFilm={iso === bootIso ? bootShare.film : null}
              pending={showingShared ? sharedHere?.pending : undefined}
              shareUrl={shareUrlFor}
              onShiftDay={shiftDay}
              onJumpTo={setSelectedDate}
              onInspect={(id) =>
                setInspectedFilm(
                  showingShared && sharedHere?.film?.id === id
                    ? sharedHere.film
                    : (titleById.get(id) ?? null)
                )
              }
            />
          )}
          <nav className="day-nav" aria-label="Change day">
            {isToday ? (
              <span />
            ) : (
              <button className="text-btn" onClick={() => setSelectedDate(todayCalDate())}>
                Back to today
              </button>
            )}
            <div className="day-nav-arrows">
              {hasExtras(cardPicks) && (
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
