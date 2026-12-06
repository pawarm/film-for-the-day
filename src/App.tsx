import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ListTab } from './components/ListView';
import { DayNav } from './components/DayNav';
import { DayStrip } from './components/DayStrip';
import { CardSkeleton, DailyReveal, TitleCard } from './components/TitleCard';
import { Topbar } from './components/Topbar';
import { addDays, type CalDate, diffDays, formatIsoDate, todayCalDate } from './engine/calendar';
import { collect, exactMatchIndex } from './engine/pick';
import { applyDateEdits } from './engine/dateEdits';
import { withCurrentCalendarNames } from './engine/themed';
import { readHomeRegion, writeHomeRegion, type HomeRegion } from './engine/region';
import { COLLECTION_NAME, listDisplayName, SAMPLE_LIST_NAME } from './engine/storage';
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
import { useFilmDetailHistory } from './useFilmDetailHistory';
import type { SharedFilm } from './useSharedFilm';

// The list page carries the list builder (CSV parsing, Wikidata): load it
// only when someone opens it, so the title card starts quicker.
const ListView = lazy(() => import('./components/ListView').then((m) => ({ default: m.ListView })));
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
      setToday((previous) => (diffDays(previous, current) === 0 ? previous : current));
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
  const changeIncludeSample = (enabled: boolean) => {
    writePref('includeSample', enabled ? 'yes' : 'no');
    setIncludeSample(enabled);
  };
  const { seenFilms, watchedDays, markSeen, markUnseen, finishDay } = useSeenFilms();
  const completedDay = watchedDays[todayIso];
  const [lastSeen, setLastSeen] = useState<{
    id: string;
    title: string;
    iso: string;
    shared: SharedFilm | null;
    url: string;
  } | null>(null);
  const [view, setView] = useState<View>('card');
  const [libraryTab, setLibraryTab] = useState<ListTab>('titles');
  // Load the library on first visit, then keep its draft and active import mounted.
  const [libraryOpened, setLibraryOpened] = useState(false);
  const showView = useCallback((next: View) => {
    if (next === 'list') setLibraryOpened(true);
    setView(next);
  }, []);
  const showLibrary = () => showView('list');
  const {
    filmId: inspectedId,
    openFilmDetails,
    closeFilmDetails,
  } = useFilmDetailHistory(view, showView);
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
  const [homeRegion, setHomeRegion] = useState<HomeRegion>(() => readHomeRegion());
  const shellRef = useRef<HTMLDivElement>(null);
  const previousDate = useRef(selectedDate);
  const focusAfterEnablingSample = useRef(false);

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
    () =>
      applyDateEdits(
        withCurrentCalendarNames(withoutSeries(sample?.dataset?.titles ?? []).films),
        sampleDateEdits
      ),
    [sample, sampleDateEdits]
  );
  const inspectedLibraryFilm =
    view === 'list' && inspectedId
      ? (titles.find((film) => film.id === inspectedId) ??
        sampleTitles.find((film) => film.id === inspectedId) ??
        (seenFilms[inspectedId]
          ? { id: inspectedId, title: seenFilms[inspectedId], dates: [] }
          : null))
      : null;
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
  const exhausted =
    !leadOf(picks) &&
    Boolean(leadOf(ownPicks) || (!activeList.isBuiltin && includeSample && leadOf(samplePicks)));

  const {
    ready,
    sharedHere,
    sharedPicks,
    showingShared: sharedAvailable,
    clearShared,
    restoreShared,
    shareUrl,
  } = useShareLink({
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
  const showNewList = useCallback(
    async (showCard: boolean) => {
      await refreshList();
      clearShared();
      setSelectedFilm(null);
      setShowImportNotice(showCard);
      if (showCard) {
        closeFilmDetails();
        setView('card');
      }
    },
    [refreshList, clearShared, closeFilmDetails]
  );

  // Lists live in IndexedDB. Until they load (and the link is read), the card
  // keeps its shape and the list name stays a placeholder.
  const waitingForList = !ready || (usingSample && !sample);

  const hasMatch = useMemo(() => {
    const ownMatch = exactMatchIndex(
      titles.filter((film) => !seenFilms[film.id]),
      homeRegion
    );
    if (!includeSample || activeList.isBuiltin) return ownMatch;
    const sampleMatch = exactMatchIndex(
      sampleTitles.filter((film) => !seenFilms[film.id]),
      homeRegion
    );
    return (date: CalDate) => ownMatch(date) || sampleMatch(date);
  }, [titles, sampleTitles, homeRegion, includeSample, activeList.isBuiltin, seenFilms]);

  const sharedLoading = sharedHere?.status === 'loading';
  const currentPicks = showingShared ? sharedPicks : orderedPicks;
  const currentLead = leadOf(currentPicks);
  const linkedToday = Boolean(bootShare.film && iso === bootIso && isToday);
  const browsingLinkedFilm =
    linkedToday &&
    selectedFilm === bootShare.film &&
    currentLead?.film.id === bootShare.film &&
    bootShare.film !== completedDay?.pick.film.id;
  const showingCompletion = Boolean(isToday && completedDay && !browsingLinkedFilm);
  const shownPicks = showingCompletion ? [completedDay.pick] : currentPicks;
  const cardFilm = leadOf(shownPicks)?.film;
  const cardLeadId = cardFilm?.id ?? null;
  const inspectedFilm =
    view === 'card' && cardFilm?.id === inspectedId ? cardFilm : inspectedLibraryFilm;
  const cardKey = `${showingCompletion ? 'watched' : showingShared ? 'shared' : recommendationList.name}|${iso}|${homeRegion}`;
  const factScope = showingCompletion
    ? `watched:${completedDay.watchedAt}`
    : recommendationList.name;
  const cardFactKey = cardLeadId ? factOrderKey(factScope, iso, cardLeadId) : null;
  const recommendationSource =
    !activeList.isBuiltin && !showingShared
      ? usingSample
        ? COLLECTION_NAME
        : listDisplayName(activeList)
      : undefined;
  const previousMatch = useMemo(() => {
    if (
      cardLeadId ||
      exhausted ||
      waitingForList ||
      activeList.isBuiltin ||
      includeSample ||
      !titles.length
    )
      return null;
    // Search the archive only. Eight years covers leap days across a skipped century.
    for (let days = 1; days <= 366 * 8; days++) {
      const date = addDays(selectedDate, -days);
      if (hasMatch(date)) return date;
    }
    return null;
  }, [
    cardLeadId,
    exhausted,
    waitingForList,
    activeList.isBuiltin,
    includeSample,
    titles,
    selectedDate,
    hasMatch,
  ]);
  const needsReveal =
    isToday &&
    !revealed &&
    !linkedToday &&
    !showingCompletion &&
    Boolean(cardLeadId) &&
    !waitingForList;

  useEffect(() => {
    if (linkedToday && cardLeadId && !waitingForList && !revealed) reveal();
  }, [linkedToday, cardLeadId, waitingForList, revealed, reveal]);

  useEffect(() => {
    if (!pickedDate && iso !== bootIso) setSelectedFilm(null);
  }, [pickedDate, iso, bootIso]);

  useEffect(() => {
    if (!focusAfterEnablingSample.current || waitingForList || view !== 'card') return;
    focusAfterEnablingSample.current = false;
    shellRef.current
      ?.querySelector<HTMLElement>('main.card .daily-reveal-button, main.card .card-title')
      ?.focus({ preventScroll: true });
  }, [includeSample, waitingForList, view]);

  const enableSampleFromCard = () => {
    focusAfterEnablingSample.current = true;
    changeIncludeSample(true);
  };

  const manageSeenFilms = () => {
    setLibraryTab('seen');
    showLibrary();
  };

  const revealFilm = () => {
    reveal((update) =>
      withViewTransition('reveal', () => {
        update();
        window.requestAnimationFrame(() => {
          shellRef.current
            ?.querySelector<HTMLElement>('main.card .card-title')
            ?.focus({ preventScroll: true });
        });
      })
    );
  };

  const selectDate = useCallback(
    (date: CalDate, filmId?: string) => {
      if (diffDays(date, todayCalDate()) > 0) return;
      clearShared();
      setShowImportNotice(false);
      setLastSeen(null);
      setSelectedFilm(filmId ?? null);
      setSelectedDate(diffDays(date, todayCalDate()) === 0 ? null : date);
    },
    [clearShared]
  );

  const shiftDay = useCallback(
    (delta: number) => {
      selectDate(addDays(selectedDate, delta));
    },
    [selectDate, selectedDate]
  );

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
    if (!lead || showingCompletion || seenFilms[lead.film.id]) return;
    markSeen(lead.film.id, lead.film.title, (update) => {
      withViewTransition('film', () => {
        update();
        setLastSeen({
          id: lead.film.id,
          title: lead.film.title,
          iso,
          shared: sharedHere,
          url: shareUrl,
        });
        setSelectedFilm(null);
        clearShared();
      });
    });
  };

  const handleWatchedToday = () => {
    const lead = leadOf(shownPicks);
    if (
      !isToday ||
      completedDay ||
      !lead ||
      sharedLoading ||
      formatIsoDate(todayCalDate()) !== todayIso
    )
      return;
    finishDay(
      {
        kind: 'watched-day',
        version: 1,
        date: todayIso,
        watchedAt: Date.now(),
        pick: lead,
        source: recommendationSource,
        factOrder: cardFactKey ? factOrders[cardFactKey] : undefined,
        shareUrl,
      },
      (update) => {
        withViewTransition('film', () => {
          update();
          setLastSeen(null);
          setSelectedFilm(null);
          clearShared();
        });
      }
    );
  };

  const undoCompletedDay = () => {
    if (!completedDay) return;
    markUnseen(completedDay.pick.film.id, (update) => {
      withViewTransition('film', () => {
        update();
        setSelectedFilm(completedDay.pick.film.id);
        window.history.replaceState(null, '', completedDay.shareUrl);
        restoreShared({
          status: 'ready',
          iso: todayIso,
          film: completedDay.pick.film,
          pending: { credits: false, facts: false },
        });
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
    // The card can change while the sheet is open, including at midnight.
    if (inspectedId && !modalOpen) closeFilmDetails();
  }, [inspectedId, modalOpen, closeFilmDetails]);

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

  return (
    <div
      ref={shellRef}
      className={`app-shell ${view === 'card' ? 'is-card' : ''} ${isToday && revealed ? 'is-revealed' : ''}`}
    >
      <Topbar
        view={view}
        selectedDate={selectedDate}
        today={today}
        daysFromToday={daysFromToday}
        homeRegion={homeRegion}
        onHomeRegionChange={selectHomeRegion}
        onPickDate={selectDate}
        hasMatch={hasMatch}
        onBackToToday={() => selectDate(todayCalDate())}
        onToggleView={() => {
          setShowImportNotice(false);
          if (view === 'card') showLibrary();
          else setView('card');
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
          ) : sharedLoading && !showingShared && !showingCompletion ? (
            // Nothing for the day yet: the title once known, placeholders for the rest.
            <CardSkeleton title={sharedHere?.film?.title} year={sharedHere?.film?.year} />
          ) : needsReveal ? (
            <DailyReveal date={today} onReveal={revealFilm} />
          ) : (
            <TitleCard
              key={cardKey}
              picks={shownPicks}
              previousMatch={previousMatch}
              exhausted={exhausted}
              onManageSeen={manageSeenFilms}
              onEnableSample={
                !activeList.isBuiltin && !includeSample ? enableSampleFromCard : undefined
              }
              completed={showingCompletion}
              onUndoCompleted={undoCompletedDay}
              onWatchedToday={
                isToday && !completedDay && !sharedLoading ? handleWatchedToday : undefined
              }
              onSeen={!showingCompletion && !sharedLoading && cardLeadId ? handleSeen : undefined}
              seenNotice={lastSeen?.iso === iso && seenFilms[lastSeen.id] ? lastSeen.title : null}
              onUndoSeen={undoSeen}
              source={showingCompletion ? completedDay.source : recommendationSource}
              selectedDate={selectedDate}
              isToday={isToday}
              showExtras={showExtras}
              homeRegion={homeRegion}
              pending={showingShared ? sharedHere?.pending : undefined}
              shareUrl={showingCompletion ? completedDay.shareUrl : shareUrl}
              factOrder={
                cardFactKey
                  ? (factOrders[cardFactKey] ??
                    (showingCompletion ? completedDay.factOrder : undefined))
                  : undefined
              }
              onFactOrder={(order) => {
                if (!cardFactKey) return;
                setFactOrders((prev) => ({ ...prev, [cardFactKey]: order }));
              }}
              onShiftDay={shiftDay}
              onJumpTo={selectDate}
              onInspect={openFilmDetails}
            />
          )}
          <DayNav
            canGoForward={!isToday}
            showExtras={
              !needsReveal && !waitingForList && hasExtras(shownPicks) ? showExtras : null
            }
            onToggleExtras={toggleExtras}
            onShiftDay={shiftDay}
          />
        </>
      )}

      {libraryOpened && (
        <Suspense fallback={null}>
          <ListView
            visible={view === 'list'}
            tab={libraryTab}
            onTabChange={setLibraryTab}
            list={activeList}
            titles={titles}
            seenFilms={seenFilms}
            onMarkUnseen={markUnseen}
            includeSample={includeSample}
            onIncludeSampleChange={changeIncludeSample}
            homeRegion={homeRegion}
            onShowCard={() => setView('card')}
            onListBuilt={showNewList}
            onListChanged={refreshList}
            onInspect={openFilmDetails}
          />
        </Suspense>
      )}

      {inspectedFilm && (
        <Suspense fallback={null}>
          <FilmDetailModal
            film={inspectedFilm}
            homeRegion={homeRegion}
            onClose={closeFilmDetails}
          />
        </Suspense>
      )}
    </div>
  );
};
