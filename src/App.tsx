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
import { DailyReveal } from './components/DailyReveal';
import { DayNav } from './components/DayNav';
import { DayStrip } from './components/DayStrip';
import { TicketCountdown } from './components/TicketCountdown';
import { CardSkeleton, TitleCard } from './components/TitleCard';
import { Topbar } from './components/Topbar';
import { WelcomePage } from './components/WelcomePage';
import {
  addDays,
  type CalDate,
  canBrowseDate,
  diffDays,
  formatIsoDate,
  nextLocalMidnight,
  oldestBrowseDate,
  parseIsoDateString,
  todayCalDate,
} from './engine/calendar';
import { createSchedule, schedulePicks } from './engine/schedule';
import { withCurrentCalendarNames } from './engine/themed';
import {
  collectionFilmsInRegion,
  parseHomeRegion,
  readHomeRegion,
  writeHomeRegion,
  type HomeRegion,
} from './engine/region';
import { COLLECTION_NAME, YOUR_LIST_LABEL } from './engine/storage';
import { hasExtras, leadOf } from './cardContent';
import { withoutSeries } from './engine/titleTypes';
import {
  isHomeScreenApp,
  parseBootSearch,
  parseShareSearch,
  shareHref,
  type ShareState,
} from './urlState';
import { withViewTransition } from './viewTransition';
import { useShareLink } from './useShareLink';
import { useYourList } from './useYourList';
import { readPref, writePref } from './prefs';
import { useSeenFilms } from './useSeenFilms';
import { useDailyReveal, type OpenedFilm } from './useDailyReveal';
import { useWelcomeProgress } from './useWelcomeProgress';
import { useFilmDetailHistory } from './useFilmDetailHistory';
import type { SharedFilm } from './useSharedFilm';
import { sharedFilmPicks } from './sharedFilm';
import type { PickResult } from './engine/types';
import type { WatchedDay } from './watchHistory';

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
      const now = new Date();
      timer = window.setTimeout(update, nextLocalMidnight(now) - now.getTime());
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

/** Backups can be restored on a different deployment of the app. */
function watchedFilmUrl(day: WatchedDay): string {
  let fingerprint: string | null = null;
  try {
    fingerprint = parseShareSearch(new URL(day.shareUrl, window.location.href).search).fingerprint;
  } catch {
    // The film and date are available even if a legacy URL is malformed.
  }
  const { kind } = day.pick;
  return shareHref(window.location, parseIsoDateString(day.date), {
    film: day.pick.film.id,
    fingerprint,
    fallback: kind === 'nearby' || kind === 'wildcard' ? kind : undefined,
  });
}

export const App: React.FC = () => {
  const today = useToday();
  const { complete, completeWelcome } = useWelcomeProgress(formatIsoDate(today));
  const [homeScreen] = useState(isHomeScreenApp);
  const [bootShare] = useState(() => parseBootSearch(window.location.search, homeScreen, today));
  const [storedHome] = useState(() => parseHomeRegion(readPref('homeRegion')));
  const [launch, setLaunch] = useState<{ home: HomeRegion; view: View } | null>(null);

  const finishWelcome = (home: HomeRegion, view: View) => {
    writeHomeRegion(home);
    setLaunch({ home, view });
    completeWelcome();
  };

  // Existing dated links still open their card directly. Visiting one does not complete setup.
  if (!complete && !storedHome && !bootShare.date) {
    return (
      <WelcomePage
        initialHome={readHomeRegion()}
        onStart={(home) => finishWelcome(home, 'card')}
        onImportList={(home) => finishWelcome(home, 'list')}
      />
    );
  }

  return (
    <FilmApp
      today={today}
      homeScreen={homeScreen}
      bootShare={bootShare}
      initialHome={launch?.home ?? readHomeRegion()}
      welcomeTarget={launch?.view}
    />
  );
};

interface FilmAppProps {
  today: CalDate;
  homeScreen: boolean;
  bootShare: ShareState;
  initialHome: HomeRegion;
  welcomeTarget?: View;
}

const FilmApp: React.FC<FilmAppProps> = ({
  today,
  homeScreen,
  bootShare,
  initialHome,
  welcomeTarget,
}) => {
  const todayIso = formatIsoDate(today);
  const { revealed, openedFilm, remember, reveal } = useDailyReveal(todayIso);
  const [clueTicket, setClueTicket] = useState<string | null>(null);
  const [showExtras, setShowExtras] = useState(() => readPref('showExtras') !== 'no');
  const [includeCollection, setIncludeCollection] = useState(
    () => readPref('includeSample') !== 'no'
  );
  const changeIncludeCollection = (enabled: boolean) => {
    writePref('includeSample', enabled ? 'yes' : 'no');
    setIncludeCollection(enabled);
  };
  const { seenFilms, watchedDays, refreshHistory, markSeen, markUnseen, finishDay } =
    useSeenFilms();
  const [lastSeen, setLastSeen] = useState<{
    id: string;
    title: string;
    iso: string;
    shared: SharedFilm | null;
    url: string;
    opened?: OpenedFilm;
  } | null>(null);
  const [view, setView] = useState<View>(welcomeTarget ?? 'card');
  const [libraryTab, setLibraryTab] = useState<ListTab>(
    welcomeTarget === 'list' ? 'lists' : 'titles'
  );
  // Load the library on first visit, then keep its draft and active import mounted.
  const [libraryOpened, setLibraryOpened] = useState(welcomeTarget === 'list');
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
  const archiveDate = pickedDate && canBrowseDate(pickedDate, today) ? pickedDate : null;
  const selectedDate = archiveDate ?? today;
  const daysFromToday = diffDays(selectedDate, today);
  const isToday = daysFromToday === 0;
  const [selectedFilm, setSelectedFilm] = useState(bootShare.film);
  /** The day the page opened on: the link's film leads only there. */
  const [bootIso] = useState(() => formatIsoDate(bootShare.date ?? today));
  const [homeRegion, setHomeRegion] = useState(initialHome);
  const shellRef = useRef<HTMLDivElement>(null);
  const previousDate = useRef(selectedDate);
  const focusAfterEnablingSample = useRef(false);
  const focusAfterWelcome = useRef(welcomeTarget === 'card');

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

  const {
    list: activeList,
    collection,
    loaded,
    refresh: refreshList,
  } = useYourList(includeCollection);
  const iso = formatIsoDate(selectedDate);
  const completedDay = watchedDays[iso];

  const selectHomeRegion = useCallback((region: HomeRegion) => {
    writeHomeRegion(region);
    setHomeRegion(region);
  }, []);

  // Films only: lists built before series were left out may still hold some.
  const titles = useMemo(() => {
    const films = withoutSeries(activeList.dataset?.titles || []).films;
    const visible = activeList.isBuiltin ? collectionFilmsInRegion(films, homeRegion) : films;
    return withCurrentCalendarNames(visible);
  }, [activeList, homeRegion]);
  const collectionTitles = useMemo(
    () =>
      withCurrentCalendarNames(
        collectionFilmsInRegion(collection?.dataset?.titles ?? [], homeRegion)
      ),
    [collection, homeRegion]
  );
  const inspectedLibraryFilm =
    view === 'list' && inspectedId
      ? (titles.find((film) => film.id === inspectedId) ??
        collectionTitles.find((film) => film.id === inspectedId) ??
        (seenFilms[inspectedId]
          ? { id: inspectedId, title: seenFilms[inspectedId], dates: [] }
          : null))
      : null;
  const ownSchedule = useMemo(() => createSchedule(titles, homeRegion), [titles, homeRegion]);
  const collectionSchedule = useMemo(
    () => createSchedule(collectionTitles, homeRegion),
    [collectionTitles, homeRegion]
  );
  const getRecommendations = useCallback(
    (date: CalDate) => {
      const key = formatIsoDate(date);
      const own = ownSchedule(date.year).get(key);
      const personal = schedulePicks(own, seenFilms);
      const mayUseCollection = !activeList.isBuiltin && includeCollection;
      // The collection fills a gap in the personal list before an undated personal wildcard.
      const preferCollection =
        mayUseCollection && (!personal.length || personal[0].kind === 'wildcard');
      const fallback = preferCollection ? collectionSchedule(date.year).get(key) : undefined;
      const available = schedulePicks(fallback, seenFilms);
      const usingCollection = preferCollection && (!collection || available.length > 0);
      const picks = usingCollection ? available : personal;
      return {
        picks,
        usingCollection,
        exhausted: !picks.length && Boolean(own?.pick || fallback?.pick),
      };
    },
    [
      ownSchedule,
      collectionSchedule,
      collection,
      activeList.isBuiltin,
      includeCollection,
      seenFilms,
    ]
  );
  const { picks, usingCollection, exhausted } = getRecommendations(selectedDate);
  const recommendationList = usingCollection && collection ? collection : activeList;
  let selectedPick: PickResult | undefined =
    pickedDate && !archiveDate ? undefined : picks.find((pick) => pick.film.id === selectedFilm);
  if (
    !selectedPick &&
    selectedFilm &&
    !(pickedDate && !archiveDate) &&
    !Object.hasOwn(seenFilms, selectedFilm)
  ) {
    const film = (usingCollection ? collectionTitles : titles).find(
      (entry) => entry.id === selectedFilm
    );
    const fallback =
      selectedFilm === bootShare.film && iso === bootIso ? bootShare.fallback : undefined;
    if (film) [selectedPick] = sharedFilmPicks(film, selectedDate, homeRegion, fallback);
  }
  const orderedPicks = selectedPick
    ? [selectedPick, ...picks.filter((pick) => pick !== selectedPick)]
    : picks;
  const lead = !isToday && completedDay ? completedDay.pick : leadOf(orderedPicks);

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
    leadFilm: lead?.film.id ?? null,
    leadFallback: lead?.kind === 'nearby' || lead?.kind === 'wildcard' ? lead.kind : undefined,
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

  // Keep the card in a loading state until IndexedDB and the link are read.
  const waitingForList = !ready || (usingCollection && !collection);

  const hasMatch = useCallback(
    (date: CalDate) =>
      Boolean(watchedDays[formatIsoDate(date)]) || getRecommendations(date).picks.length > 0,
    [watchedDays, getRecommendations]
  );

  const sharedLoading = sharedHere?.status === 'loading';
  const currentPicks = showingShared ? sharedPicks : orderedPicks;
  const currentLead = leadOf(currentPicks);
  const linkedToday = Boolean(bootShare.film && iso === bootIso && isToday);
  const browsingLinkedFilm =
    linkedToday &&
    selectedFilm === bootShare.film &&
    currentLead?.film.id === bootShare.film &&
    bootShare.film !== completedDay?.pick.film.id;
  const showingCompletion = Boolean(completedDay && !browsingLinkedFilm);
  const pinned =
    isToday && openedFilm && !browsingLinkedFilm && !seenFilms[openedFilm.pick.film.id]
      ? openedFilm
      : null;
  const shownPicks = showingCompletion
    ? [completedDay.pick]
    : pinned
      ? [pinned.pick]
      : currentPicks;
  const cardLead = leadOf(shownPicks);
  const cardFilm = cardLead?.film;
  const cardLeadId = cardFilm?.id ?? null;
  const inspectedFilm =
    view === 'card' && cardFilm?.id === inspectedId ? cardFilm : inspectedLibraryFilm;
  const cardKey = `${showingCompletion ? 'watched' : showingShared ? 'shared' : recommendationList.name}|${iso}|${homeRegion}`;
  const liveSource =
    !activeList.isBuiltin && !showingShared
      ? usingCollection
        ? COLLECTION_NAME
        : YOUR_LIST_LABEL
      : undefined;
  const recommendationSource = pinned ? pinned.source : liveSource;
  const recommendationUrl = pinned?.shareUrl ?? shareUrl;
  const completedSource = completedDay?.source
    ? completedDay.source === COLLECTION_NAME
      ? COLLECTION_NAME
      : YOUR_LIST_LABEL
    : undefined;
  const previousMatch = useMemo(() => {
    if (
      cardLeadId ||
      exhausted ||
      waitingForList ||
      activeList.isBuiltin ||
      includeCollection ||
      !titles.length
    )
      return null;
    const archiveDays = diffDays(selectedDate, oldestBrowseDate(today));
    for (let days = 1; days <= archiveDays; days++) {
      const date = addDays(selectedDate, -days);
      if (hasMatch(date)) return date;
    }
    return null;
  }, [
    cardLeadId,
    exhausted,
    waitingForList,
    activeList.isBuiltin,
    includeCollection,
    titles,
    selectedDate,
    hasMatch,
    today,
  ]);
  const needsReveal =
    isToday && !revealed && !linkedToday && !showingCompletion && cardLead && !waitingForList;
  const ticketKey = `${todayIso}|${homeRegion}|${cardLeadId}`;

  useEffect(() => {
    if (
      !isToday ||
      view !== 'card' ||
      !cardLead ||
      sharedLoading ||
      waitingForList ||
      showingCompletion
    )
      return;
    if (pinned || (openedFilm && browsingLinkedFilm && !seenFilms[openedFilm.pick.film.id])) return;
    const film = { pick: cardLead, source: recommendationSource, shareUrl: recommendationUrl };
    if (!revealed && linkedToday) reveal(film);
    else if (revealed) remember(film);
  }, [
    isToday,
    view,
    cardLead,
    sharedLoading,
    waitingForList,
    showingCompletion,
    pinned,
    openedFilm,
    browsingLinkedFilm,
    seenFilms,
    recommendationSource,
    recommendationUrl,
    revealed,
    linkedToday,
    reveal,
    remember,
  ]);

  useEffect(() => {
    if (pickedDate && !archiveDate) setSelectedDate(null);
    if (!archiveDate && (pickedDate || iso !== bootIso)) setSelectedFilm(null);
  }, [archiveDate, pickedDate, iso, bootIso]);

  useEffect(() => {
    if (
      (!focusAfterEnablingSample.current && !focusAfterWelcome.current) ||
      waitingForList ||
      view !== 'card'
    )
      return;
    focusAfterEnablingSample.current = false;
    focusAfterWelcome.current = false;
    shellRef.current
      ?.querySelector<HTMLElement>('main.card .daily-reveal-button, main.card .card-title')
      ?.focus({ preventScroll: true });
  }, [includeCollection, waitingForList, view]);

  const enableCollectionFromCard = () => {
    focusAfterEnablingSample.current = true;
    changeIncludeCollection(true);
  };

  const manageSeenFilms = () => {
    setLibraryTab('seen');
    showLibrary();
  };

  const revealFilm = () => {
    if (!cardLead) return;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      navigator.vibrate?.(18);
    }
    reveal(
      { pick: cardLead, source: recommendationSource, shareUrl: recommendationUrl },
      (update) =>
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
      const currentToday = todayCalDate();
      if (!canBrowseDate(date, currentToday)) return;
      clearShared();
      setShowImportNotice(false);
      setLastSeen(null);
      setSelectedFilm(filmId ?? null);
      setSelectedDate(diffDays(date, currentToday) === 0 ? null : date);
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
    const opened =
      isToday && (!openedFilm || openedFilm.pick.film.id === lead.film.id)
        ? { pick: lead, source: recommendationSource, shareUrl: recommendationUrl }
        : undefined;
    markSeen(lead.film.id, lead.film.title, (update) => {
      withViewTransition('film', () => {
        update();
        setLastSeen({
          id: lead.film.id,
          title: lead.film.title,
          iso,
          shared: sharedHere,
          url: recommendationUrl,
          opened,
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
        shareUrl: recommendationUrl,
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
        const url = watchedFilmUrl(completedDay);
        remember({ pick: completedDay.pick, source: completedSource, shareUrl: url });
        window.history.replaceState(null, '', url);
        restoreShared({
          status: 'ready',
          iso: todayIso,
          film: completedDay.pick.film,
          fallback: completedDay.pick.kind === 'exact' ? undefined : completedDay.pick.kind,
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
        if (isToday && lastSeen.opened) remember(lastSeen.opened);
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
            <strong>{YOUR_LIST_LABEL} is ready</strong> · {titles.length}{' '}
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
            <DailyReveal
              key={ticketKey}
              date={today}
              pick={cardLead}
              showingClues={clueTicket === ticketKey}
              onShowClues={() => setClueTicket(ticketKey)}
              onReveal={revealFilm}
            />
          ) : (
            <TitleCard
              key={cardKey}
              picks={shownPicks}
              previousMatch={previousMatch}
              exhausted={exhausted}
              onManageSeen={manageSeenFilms}
              onEnableCollection={
                !activeList.isBuiltin && !includeCollection ? enableCollectionFromCard : undefined
              }
              completed={showingCompletion}
              onUndoCompleted={isToday ? undoCompletedDay : undefined}
              onWatchedToday={
                isToday && !completedDay && !sharedLoading ? handleWatchedToday : undefined
              }
              onSeen={!showingCompletion && !sharedLoading && cardLeadId ? handleSeen : undefined}
              seenNotice={lastSeen?.iso === iso && seenFilms[lastSeen.id] ? lastSeen.title : null}
              onUndoSeen={undoSeen}
              source={showingCompletion ? completedSource : recommendationSource}
              selectedDate={selectedDate}
              isToday={isToday}
              showExtras={showExtras}
              homeRegion={homeRegion}
              pending={showingShared ? sharedHere?.pending : undefined}
              shareUrl={showingCompletion ? watchedFilmUrl(completedDay) : recommendationUrl}
              onShiftDay={shiftDay}
              onJumpTo={selectDate}
              onInspect={openFilmDetails}
            />
          )}
          <footer>
            {isToday && <TicketCountdown />}
            <DayNav
              canGoBack={canBrowseDate(addDays(selectedDate, -1), today)}
              canGoForward={!isToday}
              showExtras={
                !needsReveal && !waitingForList && hasExtras(shownPicks) ? showExtras : null
              }
              onToggleExtras={toggleExtras}
              onShiftDay={shiftDay}
            />
          </footer>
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
            watchedDays={watchedDays}
            onHistoryRestored={refreshHistory}
            openImportOnMount={welcomeTarget === 'list'}
            onMarkUnseen={markUnseen}
            includeCollection={includeCollection}
            onIncludeCollectionChange={changeIncludeCollection}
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
