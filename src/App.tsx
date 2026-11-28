import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DayNav } from './components/DayNav';
import { DayStrip } from './components/DayStrip';
import { FilmDetailModal } from './components/FilmDetailModal';
import { CardSkeleton, TitleCard } from './components/TitleCard';
import { Topbar } from './components/Topbar';
import {
  addDays,
  collect,
  diffDays,
  exactMatchIndex,
  findNextMatch,
  formatIsoDate,
  todayCalDate,
} from './engine/pick';
import type { CalDate } from './engine/pick';
import { applyDateEdits } from './engine/dateEdits';
import { readHomeRegion, writeHomeRegion, type HomeRegion } from './engine/region';
import { getBuiltinSampleList, listDisplayName, loadAllLists } from './engine/storage';
import type { StoredList } from './engine/storage';
import type { TitleRecord } from './engine/types';
import { hasExtras } from './cardContent';
import { cardNotice } from './cardNotice';
import { withoutSeries } from './engine/titleTypes';
import { buildShareSearch, parseShareSearch, replaceShareSearch, shareHref } from './urlState';
import { withViewTransition } from './viewTransition';
import { fallbackList, listFingerprint, resolveLinkedList } from './linkedList';
import { sharedFilmPicks } from './sharedFilm';
import { useDateEdits } from './useDateEdits';
import { useSharedFilm } from './useSharedFilm';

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

function fingerprintOf(list: StoredList): string {
  return listFingerprint(list.dataset?.titles ?? list.titles);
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
  const [linkNotice, setLinkNotice] = useState<LinkNotice | null>(null);
  /** A link's date that isn't a real day; said on the day shown instead, until you move on. */
  const [unreadDate, setUnreadDate] = useState<string | null>(() => bootShare.unreadDate ?? null);
  const linkResolved = useRef(false);

  const iso = formatIsoDate(selectedDate);
  const { sharedHere, openSharedFilm, clearShared } = useSharedFilm(iso);
  const dateEdits = useDateEdits(activeListName);

  const selectHomeRegion = useCallback((region: HomeRegion) => {
    writeHomeRegion(region);
    setHomeRegion(region);
  }, []);

  /** An explicit choice: the only place the active list is remembered. */
  const selectList = useCallback(
    (name: string) => {
      setActiveListName(name);
      writeSetting(ACTIVE_LIST_KEY, name);
      setLinkNotice(null);
      clearShared();
    },
    [clearShared]
  );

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

  // The note about a link's unreadable date goes once you leave its day.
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

  // Films only: lists built before series were left out may still hold some.
  const titles = useMemo(
    () =>
      applyDateEdits(withoutSeries(activeList?.dataset?.titles || []).films, dateEdits.dateEdits),
    [activeList, dateEdits.dateEdits]
  );

  const titleById = useMemo(() => new Map(titles.map((t) => [t.id, t])), [titles]);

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

  const today = todayCalDate();
  const daysFromToday = diffDays(selectedDate, today);
  const isToday = daysFromToday === 0;

  const notice = cardNotice({
    shared: sharedHere
      ? { status: sharedHere.status, from: sharedHere.from, hasFilm: Boolean(sharedHere.film) }
      : null,
    showingShared,
    missingList:
      linkNotice && linkNotice.iso === iso && linkNotice.list === activeListName
        ? linkNotice.missing
        : null,
    unreadDate: iso === bootIso ? unreadDate : null,
    yourList: activeList?.isBuiltin
      ? 'the sample list'
      : `your “${activeList ? listDisplayName(activeList) : activeListName}”`,
  });
  const clearNotice = {
    shared: clearShared,
    link: () => setLinkNotice(null),
    date: () => setUnreadDate(null),
  };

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
    : (activeList && listDisplayName(activeList)) || '';

  return (
    <div
      className={`app-shell ${view === 'card' ? 'is-card' : ''} ${
        view === 'card' && notice && !waitingForList ? 'has-notice' : ''
      }`}
    >
      <Topbar
        view={view}
        selectedDate={selectedDate}
        iso={iso}
        daysFromToday={daysFromToday}
        listLabel={listLabel}
        onPickDate={setSelectedDate}
        onToggleView={() => setView(view === 'list' ? 'card' : 'list')}
        onShowCard={() => setView('card')}
      />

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
              <button className="text-btn" onClick={clearNotice[notice.clears]}>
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
          <DayNav
            isToday={isToday}
            showExtras={hasExtras(cardPicks) ? showExtras : null}
            onBackToToday={() => setSelectedDate(todayCalDate())}
            onToggleExtras={toggleExtras}
            onShiftDay={shiftDay}
          />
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
        onHideDate={dateEdits.hide}
        onShowDate={dateEdits.show}
        onAddDate={dateEdits.add}
      />
    </div>
  );
};
