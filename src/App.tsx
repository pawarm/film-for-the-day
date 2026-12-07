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
  liveShareSearch,
  replaceShareSearch,
  ticketSearch,
  type ShareState,
} from './urlState';
import { withViewTransition } from './viewTransition';
import { useYourList } from './useYourList';
import { readPref, writePref } from './prefs';
import { useSeenFilms } from './useSeenFilms';
import { useDailyReveal, type OpenedFilm } from './useDailyReveal';
import { useWelcomeProgress } from './useWelcomeProgress';
import { useFilmDetailHistory } from './useFilmDetailHistory';
import { sharedFilmPicks } from './sharedFilm';
import type { PickResult } from './engine/types';
import { shareText } from './interfaceText';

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

interface OpenedTicket {
  date: string;
  home: HomeRegion;
  filmId: string;
}

function absoluteShareUrl(search: string): string {
  return `${window.location.origin}${window.location.pathname}${search}`;
}

export const App: React.FC = () => {
  const today = useToday();
  const { complete, completeWelcome } = useWelcomeProgress(formatIsoDate(today));
  const [homeScreen] = useState(isHomeScreenApp);
  const [bootShare] = useState(() => parseBootSearch(window.location.search, homeScreen, today));
  const [storedHome] = useState(() => parseHomeRegion(readPref('homeRegion')));
  const [launch, setLaunch] = useState<{ home: HomeRegion; view: View } | null>(null);
  const [setupTicket, setSetupTicket] = useState<OpenedTicket | null>(null);
  const needsSetup = !complete && !storedHome;
  const setupOpen = setupTicket !== null && launch === null;

  const startTicketSetup = (ticket: OpenedTicket) => {
    replaceShareSearch(window.location, window.history, '');
    setSetupTicket(ticket);
  };

  const finishWelcome = (home: HomeRegion, view: View) => {
    writeHomeRegion(home);
    setLaunch({ home, view });
    completeWelcome();
  };

  // Existing dated links still open their card directly. Visiting one does not complete setup.
  if (setupOpen || (needsSetup && !bootShare.date)) {
    return (
      <WelcomePage
        initialHome={setupTicket?.home ?? readHomeRegion()}
        focusHeading={setupOpen}
        onStart={(home) => finishWelcome(home, 'card')}
        onImportList={(home) => finishWelcome(home, 'list')}
      />
    );
  }

  return (
    <FilmApp
      today={today}
      homeScreen={homeScreen}
      bootShare={setupTicket ? parseBootSearch('', homeScreen, today) : bootShare}
      initialHome={launch?.home ?? readHomeRegion()}
      welcomeTarget={launch?.view}
      welcomeTicket={setupTicket}
      onSetupTicket={needsSetup ? startTicketSetup : undefined}
    />
  );
};

interface FilmAppProps {
  today: CalDate;
  homeScreen: boolean;
  bootShare: ShareState;
  initialHome: HomeRegion;
  welcomeTarget?: View;
  welcomeTicket: OpenedTicket | null;
  onSetupTicket?: (ticket: OpenedTicket) => void;
}

const FilmApp: React.FC<FilmAppProps> = ({
  today,
  homeScreen,
  bootShare,
  initialHome,
  welcomeTarget,
  welcomeTicket,
  onSetupTicket,
}) => {
  const todayIso = formatIsoDate(today);
  const { revealed, openedFilm, remember, reveal } = useDailyReveal(todayIso);
  const [clueTicket, setClueTicket] = useState<string | null>(null);
  const [visitingTicket, setVisitingTicket] = useState(bootShare.sealed);
  const [ticketOpened, setTicketOpened] = useState(false);
  const [adoption, setAdoption] = useState(welcomeTicket);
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
    bootShare.date && (bootShare.sealed || diffDays(bootShare.date, today) < 0)
      ? bootShare.date
      : null
  );
  const archiveDate = pickedDate && canBrowseDate(pickedDate, today) ? pickedDate : null;
  const selectedDate = archiveDate ?? today;
  const daysFromToday = diffDays(selectedDate, today);
  const isToday = daysFromToday === 0;
  const [selectedFilm, setSelectedFilm] = useState(bootShare.film);
  /** The day the page opened on: the link's film leads only there. */
  const [bootIso] = useState(() => formatIsoDate(bootShare.date ?? today));
  const [homeRegion, setHomeRegion] = useState(initialHome);
  const iso = formatIsoDate(selectedDate);
  const sharedTicketHome = visitingTicket && iso === bootIso ? bootShare.home : null;
  const displayHome = sharedTicketHome ?? homeRegion;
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
  } = useYourList(includeCollection || Boolean(bootShare.film || sharedTicketHome));
  const completedDay = watchedDays[iso];

  const selectHomeRegion = useCallback((region: HomeRegion) => {
    writeHomeRegion(region);
    setHomeRegion(region);
    setVisitingTicket(false);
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
  const ownLead = leadOf(picks);
  const recommendationList = usingCollection && collection ? collection : activeList;
  const collectionLead = activeList.isBuiltin
    ? ownSchedule(selectedDate.year).get(iso)?.pick
    : null;
  const ticketSchedule = useMemo(() => {
    if (!sharedTicketHome || sharedTicketHome === homeRegion) return collectionSchedule;
    const available = collectionFilmsInRegion(collection?.dataset?.titles ?? [], sharedTicketHome);
    return createSchedule(
      withCurrentCalendarNames(withoutSeries(available).films),
      sharedTicketHome
    );
  }, [sharedTicketHome, homeRegion, collection, collectionSchedule]);
  const ticketPick = sharedTicketHome ? ticketSchedule(selectedDate.year).get(iso)?.pick : null;

  const isBootFilm = Boolean(selectedFilm && selectedFilm === bootShare.film && iso === bootIso);
  const bootFallback = isBootFilm ? bootShare.fallback : undefined;
  let selectedPick: PickResult | undefined =
    pickedDate && !archiveDate ? undefined : picks.find((pick) => pick.film.id === selectedFilm);
  if (
    selectedPick &&
    isBootFilm &&
    ((bootFallback && selectedPick.kind !== bootFallback) ||
      (bootShare.home && bootShare.home !== homeRegion))
  ) {
    selectedPick = undefined;
  }
  if (
    !selectedPick &&
    selectedFilm &&
    !(pickedDate && !archiveDate) &&
    (isBootFilm || !Object.hasOwn(seenFilms, selectedFilm))
  ) {
    const localFilm =
      titles.find((film) => film.id === selectedFilm) ??
      collection?.dataset?.titles.find((film) => film.id === selectedFilm);
    const film =
      localFilm ??
      (isBootFilm && bootShare.title
        ? { id: selectedFilm, title: bootShare.title, year: bootShare.year, dates: [] }
        : null);
    if (film) {
      const [pick] = sharedFilmPicks(
        film,
        selectedDate,
        bootShare.home ?? homeRegion,
        bootFallback
      );
      // A film from another personal list may have no date facts in this browser.
      selectedPick =
        pick ??
        (isBootFilm
          ? { film, score: 0, reasons: [], has_exact: false, kind: bootFallback ?? 'exact' }
          : undefined);
    }
  }
  const orderedPicks = selectedPick
    ? [selectedPick, ...picks.filter((pick) => pick.film.id !== selectedPick.film.id)]
    : picks;
  const browsingLinkedFilm =
    isBootFilm && selectedPick && bootShare.film !== completedDay?.pick.film.id;

  /** Show the imported list, leaving room for the import summary when rows were skipped. */
  const showNewList = useCallback(
    async (showCard: boolean) => {
      await refreshList();
      setVisitingTicket(false);
      setSelectedFilm(null);
      setShowImportNotice(showCard);
      if (showCard) {
        closeFilmDetails();
        setView('card');
      }
    },
    [refreshList, closeFilmDetails]
  );

  const loadingLists = !loaded || ((usingCollection || sharedTicketHome) && !collection);
  const waitingForList = loadingLists || adoption !== null;

  const hasMatch = useCallback(
    (date: CalDate) =>
      Boolean(watchedDays[formatIsoDate(date)]) || getRecommendations(date).picks.length > 0,
    [watchedDays, getRecommendations]
  );

  const linkedToday = Boolean(isToday && browsingLinkedFilm);
  const showingCompletion = Boolean(completedDay && !sharedTicketHome && !browsingLinkedFilm);
  const pinned =
    isToday && openedFilm && !browsingLinkedFilm && !seenFilms[openedFilm.pick.film.id]
      ? openedFilm
      : null;
  const shownPicks = sharedTicketHome
    ? ticketPick
      ? [ticketPick]
      : []
    : showingCompletion
      ? [completedDay.pick]
      : pinned
        ? [pinned.pick]
        : orderedPicks;
  const cardLead = leadOf(shownPicks);
  const cardFilm = cardLead?.film;
  const cardLeadId = cardFilm?.id ?? null;
  const inspectedFilm =
    view === 'card' && cardFilm?.id === inspectedId ? cardFilm : inspectedLibraryFilm;
  const cardKey = `${showingCompletion ? 'watched' : sharedTicketHome || browsingLinkedFilm ? 'shared' : recommendationList.name}|${iso}|${displayHome}`;
  const ownSource = activeList.isBuiltin
    ? undefined
    : usingCollection
      ? COLLECTION_NAME
      : YOUR_LIST_LABEL;
  const liveSource =
    sharedTicketHome || (browsingLinkedFilm && cardLeadId !== ownLead?.film.id)
      ? undefined
      : ownSource;
  const recommendationSource = pinned && !sharedTicketHome ? pinned.source : liveSource;
  const shareHome = browsingLinkedFilm ? (bootShare.home ?? homeRegion) : displayHome;
  const namedSearch = cardLead ? ticketSearch(selectedDate, shareHome, cardLead) : '';
  const recommendationUrl = absoluteShareUrl(namedSearch || `?date=${iso}`);
  const sealedSearch =
    sharedTicketHome || (activeList.isBuiltin && cardLeadId === collectionLead?.film.id)
      ? ticketSearch(selectedDate, displayHome)
      : '';

  const liveSearch = sharedTicketHome
    ? sealedSearch
    : browsingLinkedFilm
      ? namedSearch
      : liveShareSearch(
          selectedDate,
          today,
          showingCompletion ? (cardLeadId ?? undefined) : undefined
        );
  useEffect(() => {
    if (waitingForList) return;
    const sync = () => replaceShareSearch(window.location, window.history, liveSearch);
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [waitingForList, liveSearch]);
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
    (sharedTicketHome
      ? !ticketOpened
      : isToday && !revealed && !linkedToday && !showingCompletion) &&
    cardLead &&
    !waitingForList;
  const ticketKey = `${iso}|${displayHome}|${cardLeadId}`;

  useEffect(() => {
    if (!adoption || loadingLists) return;
    if (
      adoption.date === todayIso &&
      !revealed &&
      !completedDay &&
      ownLead?.film.id === adoption.filmId
    ) {
      reveal({
        pick: ownLead,
        source: ownSource,
        shareUrl: absoluteShareUrl(ticketSearch(today, homeRegion, ownLead)),
      });
    }
    setAdoption(null);
  }, [
    adoption,
    loadingLists,
    today,
    todayIso,
    revealed,
    completedDay,
    ownLead,
    homeRegion,
    ownSource,
    reveal,
  ]);

  useEffect(() => {
    if (
      !isToday ||
      view !== 'card' ||
      !cardLead ||
      seenFilms[cardLead.film.id] ||
      sharedTicketHome ||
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
    sharedTicketHome,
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
    const apply = (update: () => void) =>
      withViewTransition('reveal', () => {
        update();
        window.requestAnimationFrame(() => {
          shellRef.current
            ?.querySelector<HTMLElement>('main.card .card-title')
            ?.focus({ preventScroll: true });
        });
      });
    const film = { pick: cardLead, source: recommendationSource, shareUrl: recommendationUrl };
    if (sharedTicketHome) {
      const openTicket = () => setTicketOpened(true);
      if (
        isToday &&
        !onSetupTicket &&
        !revealed &&
        !completedDay &&
        ownLead &&
        ownLead.film.id === cardLeadId
      ) {
        reveal(
          {
            pick: ownLead,
            source: ownSource,
            shareUrl: absoluteShareUrl(ticketSearch(today, homeRegion, ownLead)),
          },
          (update) =>
            apply(() => {
              openTicket();
              update();
            })
        );
      } else {
        apply(openTicket);
      }
    } else {
      reveal(film, apply);
    }
  };

  const selectDate = useCallback((date: CalDate, filmId?: string) => {
    const currentToday = todayCalDate();
    if (!canBrowseDate(date, currentToday)) return;
    setVisitingTicket(false);
    setShowImportNotice(false);
    setLastSeen(null);
    setSelectedFilm(filmId ?? null);
    setSelectedDate(diffDays(date, currentToday) === 0 ? null : date);
  }, []);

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
          opened,
        });
        setSelectedFilm(null);
      });
    });
  };

  const handleWatchedToday = () => {
    const lead = leadOf(shownPicks);
    if (
      !isToday ||
      completedDay ||
      !lead ||
      sharedTicketHome ||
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
        remember({
          pick: completedDay.pick,
          source: completedSource,
          shareUrl: recommendationUrl,
        });
      });
    });
  };

  const undoSeen = () => {
    if (!lastSeen) return;
    markUnseen(lastSeen.id, (update) => {
      withViewTransition('film', () => {
        update();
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
      className={`app-shell ${view === 'card' ? 'is-card' : ''} ${(isToday && revealed) || (sharedTicketHome && ticketOpened) ? 'is-revealed' : ''}`}
    >
      <Topbar
        view={view}
        selectedDate={selectedDate}
        today={today}
        daysFromToday={daysFromToday}
        homeRegion={displayHome}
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
          ) : needsReveal ? (
            <DailyReveal
              key={ticketKey}
              date={selectedDate}
              isToday={isToday}
              pick={cardLead}
              showingClues={clueTicket === ticketKey}
              onShowClues={() => setClueTicket(ticketKey)}
              onReveal={revealFilm}
              shareUrl={sealedSearch ? absoluteShareUrl(sealedSearch) : undefined}
            />
          ) : (
            <TitleCard
              key={cardKey}
              picks={shownPicks}
              previousMatch={previousMatch}
              exhausted={!sharedTicketHome && exhausted}
              onManageSeen={manageSeenFilms}
              onEnableCollection={
                !activeList.isBuiltin && !includeCollection ? enableCollectionFromCard : undefined
              }
              completed={showingCompletion}
              onUndoCompleted={isToday ? undoCompletedDay : undefined}
              onWatchedToday={
                isToday && !completedDay && !sharedTicketHome ? handleWatchedToday : undefined
              }
              onSeen={
                !showingCompletion && !sharedTicketHome && cardLeadId && !seenFilms[cardLeadId]
                  ? handleSeen
                  : undefined
              }
              ticketAction={
                sharedTicketHome && cardLead
                  ? onSetupTicket
                    ? {
                        label: shareText.setup,
                        onClick: () =>
                          onSetupTicket({
                            date: iso,
                            home: sharedTicketHome,
                            filmId: cardLead.film.id,
                          }),
                      }
                    : {
                        label: shareText.goToTonight,
                        onClick: () => selectDate(todayCalDate()),
                      }
                  : undefined
              }
              seenNotice={lastSeen?.iso === iso && seenFilms[lastSeen.id] ? lastSeen.title : null}
              onUndoSeen={undoSeen}
              source={showingCompletion ? completedSource : recommendationSource}
              selectedDate={selectedDate}
              isToday={isToday}
              showExtras={showExtras}
              homeRegion={displayHome}
              shared={Boolean(browsingLinkedFilm)}
              shareUrl={recommendationUrl}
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
            homeRegion={view === 'card' ? displayHome : homeRegion}
            onClose={closeFilmDetails}
          />
        </Suspense>
      )}
    </div>
  );
};
