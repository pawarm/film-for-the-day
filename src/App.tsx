import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DayNav } from './components/DayNav';
import { DayStrip } from './components/DayStrip';
import { CardSkeleton, DailyReveal, TitleCard } from './components/TitleCard';
import { Topbar } from './components/Topbar';
import { addDays, type CalDate, diffDays, formatIsoDate, todayCalDate } from './engine/calendar';
import { collect, exactMatchIndex } from './engine/pick';
import { applyDateEdits } from './engine/dateEdits';
import { withCurrentCalendarNames } from './engine/themed';
import { readHomeRegion, writeHomeRegion, type HomeRegion } from './engine/region';
import { listDisplayName, SAMPLE_LIST_NAME } from './engine/storage';
import type { TitleRecord } from './engine/types';
import { dayFilms, hasExtras, leadOf } from './cardContent';
import { factOrderKey } from './factOrder';
import { withoutSeries } from './engine/titleTypes';
import { isHomeScreenApp, parseBootSearch } from './urlState';
import { withViewTransition } from './viewTransition';
import { useDateEdits } from './useDateEdits';
import { useShareLink } from './useShareLink';
import { useYourList } from './useYourList';
import { readPref, writePref } from './prefs';
import { useSeenFilms } from './useSeenFilms';
import { useDailyReveal } from './useDailyReveal';
import type { SharedFilm } from './useSharedFilm';

// The list page carries the list builder (CSV parsing, Wikidata): load it
// only when someone opens it, so the title card starts quicker.
const ListView = lazy(() =>
  import('./components/ListView').then((m) => ({ default: m.ListView }))
);
const FilmDetailModal = lazy(() =>
  import('./components/FilmDetailModal').then((m) => ({ default: m.FilmDetailModal }))
);

type View = 'card' | 'list';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function useToday() {
  const [today, setToday] = useState(todayCalDate);
  useEffect(() => {
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      const current = todayCalDate();
      setToday((previous) => diffDays(previous, current) === 0 ? previous : current);
      const nextMidnight = new Date().setHours(24, 0, 0, 0);
      timer = window.setTimeout(update, nextMidnight - Date.now());
    };
    update();
    window.addEventListener('focus', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', update);
    };
  }, []);
  return today;
}

export const App: React.FC = () => {
  const today = useToday();
  const todayIso = formatIsoDate(today);
  const { revealed, reveal } = useDailyReveal(todayIso);
  const [homeScreen] = useState(isHomeScreenApp);
  const [bootShare] = useState(() => parseBootSearch(window.location.search, homeScreen, today));
  const [showExtras, setShowExtras] = useState(() => readPref('showExtras') !== 'no');
  const [includeSample, setIncludeSample] = useState(() => readPref('includeSample') !== 'no');
  const { seenFilms, markSeen, markUnseen } = useSeenFilms();
  const [lastSeen, setLastSeen] = useState<{ id: string; title: string; iso: string; shared: SharedFilm | null; url: string } | null>(null);
  const [view, setView] = useState<View>('card');
  const [showImportNotice, setShowImportNotice] = useState(false);
  // Null follows today when the date rolls over. Archive dates stay pinned.
  const [pickedDate, setSelectedDate] = useState<CalDate | null>(() =>
    bootShare.date && diffDays(bootShare.date, today) < 0 ? bootShare.date : null
  );
  const selectedDate = pickedDate && diffDays(pickedDate, today) < 0 ? pickedDate : today;
  const daysFromToday = diffDays(selectedDate, today);
  const isToday = daysFromToday === 0;
  const [selectedFilm, setSelectedFilm] = useState(bootShare.film);
  /** Promoted facts, kept while the card is left and opened again. */
  const [factOrders, setFactOrders] = useState<Record<string, string[]>>({});
  /** The day the page opened on: the link's film leads only there. */
  const [bootIso] = useState(() => formatIsoDate(bootShare.date ?? today));
  const [inspectedFilm, setInspectedFilm] = useState<TitleRecord | null>(null);
  const [homeRegion, setHomeRegion] = useState<HomeRegion>(() => readHomeRegion());
  const shellRef = useRef<HTMLDivElement>(null);
  const previousDate = useRef(selectedDate);

  useLayoutEffect(() => {
    const delta = diffDays(selectedDate, previousDate.current);
    previousDate.current = selectedDate;
    if (delta === 0) return;
    const card = shellRef.current?.querySelector<HTMLElement>('main.card');
    if (card) card.dataset.dayDirection = delta > 0 ? 'forward' : 'backward';
  }, [selectedDate]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!homeScreen || view !== 'card' || !shell) return;

    // Let short viewports and enlarged text scroll if the card needs more room.
    const root = document.documentElement;
    const syncScroll = () => {
      root.classList.toggle('lock-card-scroll', shell.offsetHeight <= root.clientHeight);
    };
    const observer = new ResizeObserver(syncScroll);
    observer.observe(shell);
    window.addEventListener('resize', syncScroll);
    syncScroll();

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncScroll);
      root.classList.remove('lock-card-scroll');
    };
  }, [homeScreen, view]);

  const { list: activeList, sample, loaded, refresh: refreshList } = useYourList(includeSample);
  const iso = formatIsoDate(selectedDate);
  const dateEdits = useDateEdits(activeList.name);
  const sampleDateEdits = useDateEdits(SAMPLE_LIST_NAME);

  const selectHomeRegion = useCallback((region: HomeRegion) => {
    writeHomeRegion(region);
    setHomeRegion(region);
  }, []);

  // Films only: lists built before series were left out may still hold some.
  const titles = useMemo(
    () =>
      applyDateEdits(
        withCurrentCalendarNames(withoutSeries(activeList.dataset?.titles || []).films),
        dateEdits
      ),
    [activeList, dateEdits]
  );

  const sampleTitles = useMemo(
    () => applyDateEdits(
      withCurrentCalendarNames(withoutSeries(sample?.dataset?.titles ?? []).films),
      sampleDateEdits
    ),
    [sample, sampleDateEdits]
  );
  const ownPicks = useMemo(
    () => dayFilms(collect(titles, selectedDate, undefined, homeRegion)),
    [titles, selectedDate, homeRegion]
  );

  const samplePicks = useMemo(
    () => dayFilms(collect(sampleTitles, selectedDate, undefined, homeRegion)),
    [sampleTitles, selectedDate, homeRegion]
  );
  const ownUnseen = ownPicks.filter((pick) => !seenFilms[pick.film.id]);
  const usingSample = !activeList.isBuiltin && includeSample && !leadOf(ownUnseen);
  const recommendationList = usingSample && sample ? sample : activeList;
  const picks = (usingSample ? samplePicks : ownPicks).filter((pick) => !seenFilms[pick.film.id]);
  const selectedPick = picks.find((pick) => pick.film.id === selectedFilm);
  const orderedPicks = selectedPick
    ? [selectedPick, ...picks.filter((pick) => pick !== selectedPick)]
    : picks;
  const exhausted = !leadOf(picks) && Boolean(
    leadOf(ownPicks) || (!activeList.isBuiltin && includeSample && leadOf(samplePicks))
  );

  const { ready, sharedHere, sharedPicks, showingShared: sharedAvailable, clearShared, restoreShared, shareUrl } =
    useShareLink({
      boot: bootShare,
      bootIso,
      list: recommendationList,
      loaded,
      selectedDate,
      homeRegion,
      leadFilm: leadOf(orderedPicks)?.film.id ?? null,
    });

  const showingShared = sharedAvailable && !seenFilms[sharedHere?.film?.id ?? ''];

  /** Show the imported list, leaving room for the import summary when rows were skipped. */
  const showNewList = useCallback(async (showCard: boolean) => {
    await refreshList();
    clearShared();
    setSelectedFilm(null);
    setShowImportNotice(showCard);
    if (showCard) setView('card');
  }, [refreshList, clearShared]);

  // Lists live in IndexedDB. Until they load (and the link is read), the card
  // keeps its shape and the list name stays a placeholder.
  const waitingForList = !ready || (usingSample && !sample);

  const hasMatch = useMemo(() => {
    const ownMatch = exactMatchIndex(titles.filter((film) => !seenFilms[film.id]), homeRegion);
    if (!includeSample || activeList.isBuiltin) return ownMatch;
    const sampleMatch = exactMatchIndex(sampleTitles.filter((film) => !seenFilms[film.id]), homeRegion);
    return (date: CalDate) => ownMatch(date) || sampleMatch(date);
  }, [titles, sampleTitles, homeRegion, includeSample, activeList.isBuiltin, seenFilms]);

  const sharedLoading = sharedHere?.status === 'loading';
  const cardPicks = showingShared ? sharedPicks : picks;
  const cardKey = `${showingShared ? 'shared' : recommendationList.name}|${iso}|${homeRegion}`;
  const shownPicks = showingShared ? sharedPicks : orderedPicks;
  const cardLeadId = leadOf(shownPicks)?.film.id ?? null;
  const cardFactKey = cardLeadId ? factOrderKey(recommendationList.name, iso, cardLeadId) : null;

  const linkedToday = Boolean(bootShare.film && iso === bootIso && isToday);
  const needsReveal = isToday && !revealed && !linkedToday && Boolean(cardLeadId) && !waitingForList;

  useEffect(() => {
    if (linkedToday && cardLeadId && !waitingForList && !revealed) reveal();
  }, [linkedToday, cardLeadId, waitingForList, revealed, reveal]);

  useEffect(() => {
    if (!pickedDate && iso !== bootIso) setSelectedFilm(null);
  }, [pickedDate, iso, bootIso]);

  const revealFilm = () => {
    reveal((update) => withViewTransition('reveal', () => {
      update();
      window.requestAnimationFrame(() => {
        shellRef.current?.querySelector<HTMLElement>('main.card .card-title')?.focus({ preventScroll: true });
      });
    }));
  };

  const selectDate = useCallback((date: CalDate, filmId?: string) => {
    if (diffDays(date, todayCalDate()) > 0) return;
    clearShared();
    setShowImportNotice(false);
    setLastSeen(null);
    setSelectedFilm(filmId ?? null);
    setSelectedDate(diffDays(date, todayCalDate()) === 0 ? null : date);
  }, [clearShared]);

  const shiftDay = useCallback((delta: number) => {
    selectDate(addDays(selectedDate, delta));
  }, [selectDate, selectedDate]);

  const toggleExtras = useCallback(() => {
    withViewTransition('extras', () => {
      setShowExtras((shown) => {
        writePref('showExtras', shown ? 'no' : 'yes');
        return !shown;
      });
    });
  }, []);

  useEffect(() => {
    if (!lastSeen) return;
    const timer = window.setTimeout(() => setLastSeen(null), 10000);
    return () => window.clearTimeout(timer);
  }, [lastSeen]);

  // A shared link may name a film already watched in this browser.
  useEffect(() => {
    if (sharedHere?.film && seenFilms[sharedHere.film.id]) clearShared();
  }, [sharedHere, seenFilms, clearShared]);

  const handleSeen = () => {
    const lead = leadOf(shownPicks);
    if (!lead || seenFilms[lead.film.id]) return;
    markSeen(lead.film.id, lead.film.title, (update) => {
      withViewTransition('film', () => {
        update();
        setLastSeen({ id: lead.film.id, title: lead.film.title, iso, shared: sharedHere, url: shareUrl });
        setSelectedFilm(null);
        clearShared();
      });
    });
  };

  const undoSeen = () => {
    if (!lastSeen) return;
    markUnseen(lastSeen.id, (update) => {
      withViewTransition('film', () => {
        update();
        if (lastSeen.shared) {
          window.history.replaceState(null, '', lastSeen.url);
          restoreShared(lastSeen.shared);
        }
        setSelectedFilm(lastSeen.id);
        setLastSeen(null);
      });
    });
  };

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

  const listLabel = waitingForList
    ? ''
    : activeList.isBuiltin
    ? `${listDisplayName(activeList)} · add yours`
    : listDisplayName(activeList);

  return (
    <div ref={shellRef} className={`app-shell ${view === 'card' ? 'is-card' : ''} ${isToday && revealed ? 'is-revealed' : ''}`}>
      <Topbar
        view={view}
        selectedDate={selectedDate}
        today={today}
        daysFromToday={daysFromToday}
        listLabel={listLabel}
        homeRegion={homeRegion}
        onHomeRegionChange={selectHomeRegion}
        onPickDate={selectDate}
        hasMatch={hasMatch}
        onBackToToday={() => selectDate(todayCalDate())}
        onToggleView={() => {
          setShowImportNotice(false);
          setView(view === 'list' ? 'card' : 'list');
        }}
        onShowCard={() => setView('card')}
      />

      {view === 'card' && (
        <DayStrip
          selectedDate={selectedDate}
          today={today}
          active={!isToday && !waitingForList}
          showOnPhone={homeScreen}
          hasMatch={waitingForList ? () => false : hasMatch}
          onSelect={selectDate}
        />
      )}
      <p className="card-import-notice" aria-live="polite" aria-atomic="true">
        {view === 'card' && showImportNotice && !waitingForList && !activeList.isBuiltin && (
          <>
            <strong>{listDisplayName(activeList)} is ready</strong> · {titles.length}{' '}
            {titles.length === 1 ? 'film' : 'films'}
          </>
        )}
      </p>
      {view === 'card' && (
        <>
          {waitingForList ? (
            <CardSkeleton />
          ) : sharedLoading && !showingShared ? (
            // Nothing for the day yet: the title once known, placeholders for the rest.
            <CardSkeleton title={sharedHere?.film?.title} year={sharedHere?.film?.year} />
          ) : needsReveal ? (
            <DailyReveal date={today} onReveal={revealFilm} />
          ) : (
            <TitleCard
              key={cardKey}
              picks={shownPicks}
              exhausted={exhausted}
              source={
                !activeList.isBuiltin && !showingShared
                  ? usingSample ? 'Default collection' : listDisplayName(activeList)
                  : undefined
              }
              selectedDate={selectedDate}
              isToday={isToday}
              showExtras={showExtras}
              homeRegion={homeRegion}
              pending={showingShared ? sharedHere?.pending : undefined}
              shareUrl={shareUrl}
              factOrder={cardFactKey ? factOrders[cardFactKey] : undefined}
              onFactOrder={(order) => {
                if (!cardFactKey) return;
                setFactOrders((prev) => ({ ...prev, [cardFactKey]: order }));
              }}
              onShiftDay={shiftDay}
              onJumpTo={selectDate}
            />
          )}
          <DayNav
            canGoForward={!isToday}
            showExtras={!needsReveal && !waitingForList && hasExtras(cardPicks) ? showExtras : null}
            onToggleExtras={toggleExtras}
            onShiftDay={shiftDay}
            onSeen={!needsReveal && !waitingForList && !sharedLoading && cardLeadId ? handleSeen : null}
            seenNotice={!needsReveal && lastSeen?.iso === iso && seenFilms[lastSeen.id] ? lastSeen.title : null}
            onUndo={undoSeen}
          />
        </>
      )}

      {view === 'list' && (
        <Suspense fallback={null}>
          <ListView
            list={activeList}
            titles={titles}
            seenFilms={seenFilms}
            onMarkUnseen={markUnseen}
            includeSample={includeSample}
            onIncludeSampleChange={(enabled) => {
              writePref('includeSample', enabled ? 'yes' : 'no');
              setIncludeSample(enabled);
            }}
            homeRegion={homeRegion}
            onShowCard={() => setView('card')}
            onListBuilt={showNewList}
            onListChanged={refreshList}
            onInspect={setInspectedFilm}
            onScreen={selectedDate}
          />
        </Suspense>
      )}

      {inspectedFilm && (
        <Suspense fallback={null}>
          <FilmDetailModal
            film={inspectedFilm}
            homeRegion={homeRegion}
            onClose={() => setInspectedFilm(null)}
          />
        </Suspense>
      )}
    </div>
  );
};
