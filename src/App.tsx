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
import { FilmDetailModal } from './components/FilmDetailModal';
import { TicketCountdown } from './components/TicketCountdown';
import { CardSkeleton, CollectionLoadError, TitleCard } from './components/TitleCard';
import { Settings } from './components/Settings';
import { Topbar } from './components/Topbar';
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
import { collectionScheduleFilms } from './engine/collectionSchedule';
import { rememberedPicks } from './rememberedPicks';
import { withCurrentCalendarNames } from './engine/themed';
import { readHomeRegion, regionLabel, writeHomeRegion, type HomeRegion } from './engine/region';
import { COLLECTION_NAME, YOUR_LIST_LABEL } from './engine/storage';
import { leadOf } from './cardContent';
import { cardMode } from './cardMode';
import { withoutSeries } from './engine/titleTypes';
import { isHomeScreenApp, parseBootSearch, replaceShareSearch, ticketSearch } from './urlState';
import { withViewTransition } from './viewTransition';
import { useYourList } from './useYourList';
import { readPref, writePref, type SuggestionFeedback } from './prefs';
import { useSeenFilms } from './useSeenFilms';
import { useSuggestionFeedback } from './useSuggestionFeedback';
import { useDailyReveal, type OpenedFilm } from './useDailyReveal';
import { useWelcomeProgress } from './useWelcomeProgress';
import { useFilmDetailHistory } from './useFilmDetailHistory';
import { sharedFilmPicks } from './sharedFilm';
import type { PickResult } from './engine/types';
import { shareText } from './interfaceText';

// The list page carries the list builder (CSV parsing, Wikidata): load it
// only when someone opens it, so the title card starts quicker.
const ListView = lazy(() => import('./components/ListView').then((m) => ({ default: m.ListView })));

type View = 'card' | 'list' | 'settings';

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

function absoluteShareUrl(search: string): string {
  return `${window.location.origin}${window.location.pathname}${search}`;
}

export const App: React.FC = () => {
  const today = useToday();
  const [homeScreen] = useState(isHomeScreenApp);
  const [bootShare] = useState(() => parseBootSearch(window.location.search, homeScreen, today));
  const todayIso = formatIsoDate(today);
  const { firstVisit, complete, completeWelcome } = useWelcomeProgress(todayIso);
  const { revealed, resealed, openedFilm, remember, reveal, reset } = useDailyReveal(todayIso);
  const [clueTicket, setClueTicket] = useState<string | null>(null);
  const [visitingTicket, setVisitingTicket] = useState(bootShare.sealed);
  const [ticketOpened, setTicketOpened] = useState(false);
  const [includeCollection, setIncludeCollection] = useState(
    () => readPref('includeSample') !== 'no'
  );
  const changeIncludeCollection = (enabled: boolean) => {
    writePref('includeSample', enabled ? 'yes' : 'no');
    setIncludeCollection(enabled);
  };
  const { seenFilms, watchedDays, refreshHistory, markSeen, markUnseen, finishDay } =
    useSeenFilms();
  const { feedback, setFilmFeedback } = useSuggestionFeedback();
  const excludedFilms = useMemo(() => {
    const excluded = Object.assign(Object.create(null), seenFilms);
    for (const [id, entry] of Object.entries(feedback)) {
      if (entry.choice === 'dismissed') excluded[id] = entry.title;
    }
    return excluded;
  }, [seenFilms, feedback]);
  const [lastDismissed, setLastDismissed] = useState<{
    id: string;
    title: string;
    iso: string;
    previous: SuggestionFeedback | null;
    opened?: OpenedFilm;
  } | null>(null);
  const [lastSeen, setLastSeen] = useState<{
    id: string;
    title: string;
    iso: string;
    opened?: OpenedFilm;
  } | null>(null);
  const [view, setView] = useState<View>('card');
  const [dayDirection, setDayDirection] = useState<'forward' | 'backward' | null>(null);
  const settingsFrom = useRef<'card' | 'list'>('card');
  const [libraryTab, setLibraryTab] = useState<ListTab>('titles');
  // Load the library on first visit, then keep its draft and active import mounted.
  const [libraryOpened, setLibraryOpened] = useState(false);
  const showView = useCallback((next: View) => {
    if (next === 'list') setLibraryOpened(true);
    setDayDirection(null);
    setView(next);
  }, []);
  const navigate = useCallback(
    (next: View, returning = false) => {
      withViewTransition(returning ? 'page-close' : 'page-open', () => showView(next));
    },
    [showView]
  );
  const showLibrary = () => navigate('list');
  // The pages share one window scroll, so a long Library page would otherwise open
  // the card part way down, with the top bar out of sight. Each page opens at its top.
  // A layout effect runs inside the view transition, before the new page is captured.
  const shownView = useRef(view);
  useLayoutEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [view]);
  const {
    filmId: inspectedId,
    openFilmDetails,
    closeFilmDetails,
  } = useFilmDetailHistory(view === 'settings' ? null : view, showView);
  const [showImportNotice, setShowImportNotice] = useState(false);
  // Null follows today when the date rolls over. Archive dates stay pinned.
  const [pickedDate, setSelectedDate] = useState<CalDate | null>(() =>
    bootShare.date && (bootShare.sealed || diffDays(bootShare.date, today) < 0)
      ? bootShare.date
      : null
  );
  const archiveDate = pickedDate && canBrowseDate(pickedDate, today) ? pickedDate : null;
  const [selectedFilm, setSelectedFilm] = useState(bootShare.film);
  const olderFilmLink = Boolean(
    selectedFilm &&
    selectedFilm === bootShare.film &&
    pickedDate &&
    diffDays(pickedDate, oldestBrowseDate(today)) < 0
  );
  const displayedDate = olderFilmLink ? pickedDate : archiveDate;
  const selectedDate = displayedDate ?? today;
  const daysFromToday = diffDays(selectedDate, today);
  const isToday = daysFromToday === 0;
  /** The day the page opened on: the link's film leads only there. */
  const [bootIso] = useState(() => formatIsoDate(bootShare.date ?? today));
  const [homeRegion, setHomeRegion] = useState(readHomeRegion);
  /** False while the home country is still a guess from the browser. */
  const [homeChosen, setHomeChosen] = useState(() => Boolean(readPref('homeRegion')));
  const iso = formatIsoDate(selectedDate);
  const sharedTicketHome = visitingTicket && iso === bootIso ? bootShare.home : null;
  const displayHome = sharedTicketHome ?? homeRegion;
  const shellRef = useRef<HTMLDivElement>(null);
  const focusAfterEnablingSample = useRef(false);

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
    collectionFailed,
    refresh: refreshList,
  } = useYourList(includeCollection || Boolean(bootShare.film || sharedTicketHome));
  const completedDay = watchedDays[iso];

  const selectHomeRegion = useCallback((region: HomeRegion) => {
    writeHomeRegion(region);
    setHomeRegion(region);
    setHomeChosen(true);
    setVisitingTicket(false);
  }, []);

  // Films only: lists built before series were left out may still hold some.
  const titles = useMemo(() => {
    const films = activeList.dataset?.titles || [];
    return activeList.isBuiltin
      ? collectionScheduleFilms(films, homeRegion)
      : withCurrentCalendarNames(withoutSeries(films).films);
  }, [activeList, homeRegion]);
  const collectionTitles = useMemo(
    () => collectionScheduleFilms(collection?.dataset?.titles ?? [], homeRegion),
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
  // Picks from the build (the collection) or kept from an earlier visit (your list)
  // spare a page building every year since 2026.
  const ownSchedule = useMemo(() => {
    if (activeList.isBuiltin || !titles.length) {
      return createSchedule(titles, homeRegion, activeList.schedulePicks?.[homeRegion]);
    }
    const { known, remember } = rememberedPicks(titles, homeRegion);
    return createSchedule(titles, homeRegion, known, remember);
  }, [titles, homeRegion, activeList.isBuiltin, activeList.schedulePicks]);
  const collectionSchedule = useMemo(
    () => createSchedule(collectionTitles, homeRegion, collection?.schedulePicks?.[homeRegion]),
    [collectionTitles, homeRegion, collection?.schedulePicks]
  );
  const getRecommendations = useCallback(
    (date: CalDate) => {
      const key = formatIsoDate(date);
      const own = ownSchedule(date.year).get(key);
      const personal = schedulePicks(own, excludedFilms);
      const mayUseCollection = !activeList.isBuiltin && includeCollection;
      // The collection fills a gap in the personal list before an undated personal wildcard.
      const preferCollection =
        mayUseCollection && (!personal.length || personal[0].kind === 'wildcard');
      const fallback = preferCollection ? collectionSchedule(date.year).get(key) : undefined;
      const available = schedulePicks(fallback, excludedFilms);
      const usingCollection = preferCollection && (!collection || available.length > 0);
      const picks = usingCollection ? available : personal;
      const exhausted = !picks.length && Boolean(own?.pick || fallback?.pick);
      const dismissedPicks =
        exhausted &&
        [own, fallback].some((day) =>
          [day?.pick, ...(day?.candidates ?? [])].some(
            (pick) => pick && feedback[pick.film.id]?.choice === 'dismissed'
          )
        );
      return { picks, usingCollection, exhausted, dismissedPicks };
    },
    [
      ownSchedule,
      collectionSchedule,
      collection,
      activeList.isBuiltin,
      includeCollection,
      excludedFilms,
      feedback,
    ]
  );
  const { picks, usingCollection, exhausted, dismissedPicks } = olderFilmLink
    ? { picks: [], usingCollection: false, exhausted: false, dismissedPicks: [] }
    : getRecommendations(selectedDate);
  const ownLead = leadOf(picks);
  const recommendationList = usingCollection && collection ? collection : activeList;
  const collectionLead =
    activeList.isBuiltin && !olderFilmLink ? ownSchedule(selectedDate.year).get(iso)?.pick : null;
  const ticketSchedule = useMemo(() => {
    if (!sharedTicketHome || sharedTicketHome === homeRegion) return collectionSchedule;
    return createSchedule(
      collectionScheduleFilms(collection?.dataset?.titles ?? [], sharedTicketHome),
      sharedTicketHome,
      collection?.schedulePicks?.[sharedTicketHome]
    );
  }, [sharedTicketHome, homeRegion, collection, collectionSchedule]);
  const ticketPick = sharedTicketHome ? ticketSchedule(selectedDate.year).get(iso)?.pick : null;

  const isBootFilm = Boolean(selectedFilm && selectedFilm === bootShare.film && iso === bootIso);
  const bootFallback = isBootFilm ? bootShare.fallback : undefined;
  let selectedPick: PickResult | undefined = picks.find((pick) => pick.film.id === selectedFilm);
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
    !(pickedDate && !displayedDate) &&
    (isBootFilm || !Object.hasOwn(excludedFilms, selectedFilm))
  ) {
    const localFilm =
      titles.find((film) => film.id === selectedFilm) ??
      collection?.dataset?.titles.find((film) => film.id === selectedFilm);
    const film =
      localFilm ??
      (isBootFilm && (bootShare.title || olderFilmLink)
        ? {
            id: selectedFilm,
            title: bootShare.title || shareText.sharedFilmTitle,
            year: bootShare.year,
            dates: [],
          }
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

  const waitingForList = !loaded || ((usingCollection || sharedTicketHome) && !collection);

  const hasMatch = useCallback(
    (date: CalDate) =>
      Boolean(watchedDays[formatIsoDate(date)]) || getRecommendations(date).picks.length > 0,
    [watchedDays, getRecommendations]
  );

  const ownSource = activeList.isBuiltin
    ? undefined
    : usingCollection
      ? COLLECTION_NAME
      : YOUR_LIST_LABEL;
  const card = cardMode({
    date: selectedDate,
    today,
    homeRegion,
    ticketHome: sharedTicketHome,
    ticketPick,
    completedDay,
    browsingLinkedFilm: Boolean(browsingLinkedFilm),
    linkHome: bootShare.home,
    openedFilm,
    excludedFilms,
    picks: orderedPicks,
    ownLeadId: ownLead?.film.id,
    listName: recommendationList.name,
    listSource: ownSource,
    onCollection: Boolean(activeList.isBuiltin),
    collectionLeadId: collectionLead?.film.id,
  });
  const {
    picks: shownPicks,
    lead: cardLead,
    pinned,
    showingCompletion,
    linkedToday,
    key: cardKey,
    source: recommendationSource,
    sealedSearch,
    addressSearch: liveSearch,
  } = card;
  const cardFilm = cardLead?.film;
  const cardLeadId = cardFilm?.id ?? null;
  const inspectedFilm =
    view === 'card' && cardFilm?.id === inspectedId ? cardFilm : inspectedLibraryFilm;
  const recommendationUrl = absoluteShareUrl(card.shareSearch);
  // Keep the original URL until the collection can resolve a shared ticket or film.
  const canSyncAddress = !waitingForList || (collectionFailed && !sharedTicketHome && !isBootFilm);
  useEffect(() => {
    if (!canSyncAddress) return;
    const sync = () => replaceShareSearch(window.location, window.history, liveSearch);
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [canSyncAddress, liveSearch]);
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
      : isToday && !revealed && !linkedToday && (!showingCompletion || resealed)) &&
    cardLead &&
    !waitingForList;
  const ticketKey = `${iso}|${displayHome}|${cardLeadId}`;
  const showingClues = clueTicket === ticketKey;
  const cardStage = needsReveal ? (showingClues ? 'clues' : 'sealed') : 'film';

  useEffect(() => {
    if (
      !isToday ||
      view !== 'card' ||
      !cardLead ||
      excludedFilms[cardLead.film.id] ||
      sharedTicketHome ||
      waitingForList ||
      showingCompletion
    )
      return;
    if (pinned || (openedFilm && browsingLinkedFilm && !excludedFilms[openedFilm.pick.film.id]))
      return;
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
    excludedFilms,
    recommendationSource,
    recommendationUrl,
    revealed,
    linkedToday,
    reveal,
    remember,
  ]);

  useEffect(() => {
    if (pickedDate && !displayedDate) setSelectedDate(null);
    if (!displayedDate && (pickedDate || iso !== bootIso)) setSelectedFilm(null);
  }, [displayedDate, pickedDate, iso, bootIso]);

  useEffect(() => {
    if (!focusAfterEnablingSample.current || waitingForList || view !== 'card') return;
    focusAfterEnablingSample.current = false;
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
      if (isToday && !revealed && !completedDay && ownLead && ownLead.film.id === cardLeadId) {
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

  const updateDate = useCallback((date: CalDate) => {
    const currentToday = todayCalDate();
    setVisitingTicket(false);
    setShowImportNotice(false);
    setLastSeen(null);
    setLastDismissed(null);
    setSelectedFilm(null);
    setSelectedDate(diffDays(date, currentToday) === 0 ? null : date);
  }, []);

  const selectDate = useCallback(
    (date: CalDate, afterUpdate?: () => void) => {
      if (!canBrowseDate(date, todayCalDate())) return;
      const delta = diffDays(date, selectedDate);
      if (delta !== 0) setDayDirection(delta < 0 ? 'backward' : 'forward');
      updateDate(date);
      afterUpdate?.();
    },
    [selectedDate, updateDate]
  );

  const resetReveal = () => {
    reset();
    setClueTicket(null);
    setTicketOpened(false);
    updateDate(today);
    setDayDirection(null);
    setView('card');
    window.requestAnimationFrame(() => {
      shellRef.current?.querySelector<HTMLElement>('.daily-reveal-button')?.focus();
    });
  };

  const shiftDay = useCallback(
    (delta: number) => {
      selectDate(addDays(selectedDate, delta));
    },
    [selectDate, selectedDate]
  );

  useEffect(() => {
    if (!lastSeen) return;
    const timer = window.setTimeout(() => setLastSeen(null), 10000);
    return () => window.clearTimeout(timer);
  }, [lastSeen]);

  const hideFilm = () => {
    if (!cardFilm) return;
    const { id, title } = cardFilm;
    const previous = feedback[id] ?? null;
    if (previous?.choice === 'dismissed') return;
    setLastDismissed({
      id,
      title,
      iso,
      previous,
      opened:
        isToday && !browsingLinkedFilm && cardLead
          ? { pick: cardLead, source: recommendationSource, shareUrl: recommendationUrl }
          : undefined,
    });
    setFilmFeedback(id, { title, choice: 'dismissed' });
    setSelectedFilm(null);
  };

  const undoDismissal = () => {
    if (!lastDismissed || feedback[lastDismissed.id]?.choice !== 'dismissed') return;
    setFilmFeedback(lastDismissed.id, lastDismissed.previous);
    if (isToday && lastDismissed.opened) remember(lastDismissed.opened);
    setSelectedFilm(lastDismissed.id);
    setLastDismissed(null);
  };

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

  const openSettings = () => {
    if (view === 'settings') return;
    settingsFrom.current = view;
    navigate('settings');
  };

  const closeSettings = useCallback(() => {
    navigate(settingsFrom.current, true);
    shellRef.current?.querySelector<HTMLElement>('#settings-toggle')?.focus();
  }, [navigate]);

  // A new visitor's first sealed ticket says what this is, until they pick a home country.
  const showWelcome = isToday && firstVisit === todayIso && !complete && !homeChosen;

  const modalOpen = inspectedFilm !== null;
  useEffect(() => {
    // The card can change while the sheet is open, including at midnight.
    if (inspectedId && !modalOpen) closeFilmDetails();
  }, [inspectedId, modalOpen, closeFilmDetails]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (view !== 'card') {
        if (e.key === 'Escape') {
          if (view === 'settings') closeSettings();
          else navigate('card', true);
        }
        return;
      }
      if (e.key === 'ArrowLeft') shiftDay(-1);
      if (e.key === 'ArrowRight') shiftDay(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, modalOpen, shiftDay, closeSettings, navigate]);

  return (
    <div
      ref={shellRef}
      data-day-direction={view === 'card' ? dayDirection : undefined}
      onAnimationEnd={(event) => {
        if (event.animationName === 'day-card-in') setDayDirection(null);
      }}
      style={
        {
          '--card-snapshot': `card-${iso}-${cardStage}`,
          '--heading-snapshot': `heading-${iso}-${cardStage}`,
          '--detail-snapshot': `detail-${iso}-${cardStage}`,
        } as React.CSSProperties
      }
      className={`app-shell ${view === 'card' ? 'is-card' : ''}`}
    >
      <Topbar
        view={view}
        backToLibrary={view === 'settings' && settingsFrom.current === 'list'}
        selectedDate={selectedDate}
        today={today}
        daysFromToday={daysFromToday}
        onPickDate={selectDate}
        hasMatch={waitingForList ? undefined : hasMatch}
        onBackToToday={() => selectDate(todayCalDate())}
        onToggleView={() => {
          setShowImportNotice(false);
          if (view === 'list') navigate('card', true);
          else showLibrary();
        }}
        onShowCard={view === 'settings' ? closeSettings : () => navigate('card', true)}
        onToggleSettings={() => {
          if (modalOpen) return;
          if (view === 'settings') closeSettings();
          else openSettings();
        }}
      />

      {view === 'card' && (
        <DayStrip
          selectedDate={selectedDate}
          today={today}
          active={!isToday && !olderFilmLink && !waitingForList}
          showOnPhone={homeScreen}
          hasMatch={waitingForList ? undefined : hasMatch}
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
          {waitingForList && collectionFailed ? (
            <CollectionLoadError />
          ) : waitingForList ? (
            <CardSkeleton />
          ) : needsReveal ? (
            <DailyReveal
              key={ticketKey}
              date={selectedDate}
              isToday={isToday}
              pick={cardLead}
              showingClues={showingClues}
              onShowClues={() => withViewTransition('clue', () => setClueTicket(ticketKey))}
              onReveal={revealFilm}
              shareUrl={sealedSearch ? absoluteShareUrl(sealedSearch) : undefined}
              welcome={
                showWelcome
                  ? {
                      // A friend's ticket is for their home, so leave ours out of it.
                      homeLabel: sharedTicketHome ? undefined : regionLabel(homeRegion),
                      onChangeHome: openSettings,
                    }
                  : undefined
              }
            />
          ) : (
            <TitleCard
              key={cardKey}
              openedTicket={Boolean(sharedTicketHome && ticketOpened)}
              picks={shownPicks}
              previousMatch={previousMatch}
              exhausted={!sharedTicketHome && exhausted}
              onManageSeen={manageSeenFilms}
              onManageHidden={
                dismissedPicks
                  ? () => {
                      setLibraryTab('hidden');
                      showLibrary();
                    }
                  : undefined
              }
              onEnableCollection={
                !activeList.isBuiltin && !includeCollection ? enableCollectionFromCard : undefined
              }
              completed={showingCompletion}
              onHide={cardLeadId && !sharedTicketHome && !olderFilmLink ? hideFilm : undefined}
              dismissedNotice={
                lastDismissed?.iso === iso && feedback[lastDismissed.id]?.choice === 'dismissed'
                  ? lastDismissed.title
                  : null
              }
              onUndoDismissal={undoDismissal}
              onUndoCompleted={isToday ? undoCompletedDay : undefined}
              onWatched={
                !showingCompletion &&
                !sharedTicketHome &&
                !olderFilmLink &&
                cardLeadId &&
                !seenFilms[cardLeadId]
                  ? isToday && !completedDay
                    ? handleWatchedToday
                    : handleSeen
                  : undefined
              }
              ticketAction={
                sharedTicketHome && cardLead
                  ? {
                      label: shareText.goToTonight,
                      onClick: () => {
                        selectDate(todayCalDate(), () => {
                          window.requestAnimationFrame(() => {
                            shellRef.current
                              ?.querySelector<HTMLElement>(
                                'main.card .daily-reveal-button, main.card .card-title'
                              )
                              ?.focus({ preventScroll: true });
                          });
                        });
                      },
                    }
                  : undefined
              }
              seenNotice={lastSeen?.iso === iso && seenFilms[lastSeen.id] ? lastSeen.title : null}
              onUndoSeen={undoSeen}
              source={showingCompletion ? completedSource : recommendationSource}
              selectedDate={selectedDate}
              isToday={isToday}
              homeRegion={displayHome}
              shared={Boolean(browsingLinkedFilm)}
              shareUrl={recommendationUrl}
              onShiftDay={shiftDay}
              onJumpTo={selectDate}
              onInspect={openFilmDetails}
            />
          )}
          <footer className="card-footer">
            <DayNav
              canGoBack={canBrowseDate(addDays(selectedDate, -1), today)}
              canGoForward={canBrowseDate(addDays(selectedDate, 1), today)}
              onShiftDay={shiftDay}
              countdown={isToday ? <TicketCountdown /> : null}
            />
          </footer>
        </>
      )}

      {view === 'settings' && (
        <Settings
          homeRegion={displayHome}
          onHomeRegionChange={selectHomeRegion}
          canReset={revealed || (!resealed && Boolean(watchedDays[todayIso]))}
          onResetReveal={resetReveal}
        />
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
            feedback={feedback}
            onRemoveFeedback={(id) => setFilmFeedback(id, null)}
            watchedDays={watchedDays}
            onHistoryRestored={refreshHistory}
            onMarkUnseen={markUnseen}
            includeCollection={includeCollection}
            onIncludeCollectionChange={changeIncludeCollection}
            homeRegion={homeRegion}
            onShowCard={() => navigate('card', true)}
            onListBuilt={showNewList}
            onListChanged={refreshList}
            onInspect={openFilmDetails}
            onDismissWelcome={
              !complete && firstVisit === todayIso && activeList.isBuiltin
                ? completeWelcome
                : undefined
            }
          />
        </Suspense>
      )}

      <FilmDetailModal
        film={inspectedFilm}
        homeRegion={view === 'card' ? displayHome : homeRegion}
        onClose={closeFilmDetails}
      />
    </div>
  );
};
