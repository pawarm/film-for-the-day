import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DayNav } from './components/DayNav';
import { DayStrip } from './components/DayStrip';
import { CardSkeleton, TitleCard } from './components/TitleCard';
import { Topbar } from './components/Topbar';
import { addDays, type CalDate, diffDays, formatIsoDate, todayCalDate } from './engine/calendar';
import { collect, exactMatchIndex, findNextMatch } from './engine/pick';
import { applyDateEdits } from './engine/dateEdits';
import { withCurrentCalendarNames } from './engine/themed';
import { readHomeRegion, writeHomeRegion, type HomeRegion } from './engine/region';
import { listDisplayName, loadBuiltinSampleList, loadDateEdits, SAMPLE_LIST_NAME } from './engine/storage';
import type { TitleRecord } from './engine/types';
import { closestPick, dayFilms, hasExtras, leadOf } from './cardContent';
import { factOrderKey } from './factOrder';
import { withoutSeries } from './engine/titleTypes';
import { isHomeScreenApp, parseBootSearch } from './urlState';
import { withViewTransition } from './viewTransition';
import { useDateEdits } from './useDateEdits';
import { useShareLink } from './useShareLink';
import { useYourList } from './useYourList';
import { readPref, writePref } from './prefs';
import { useFilmOrder } from './useFilmOrder';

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

function isChooserTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[aria-haspopup]') !== null;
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
  const [homeScreen] = useState(isHomeScreenApp);
  const [bootShare] = useState(() => parseBootSearch(window.location.search, homeScreen, today));
  const [showExtras, setShowExtras] = useState(() => readPref('showExtras') !== 'no');
  const [view, setView] = useState<View>('card');
  const [showImportNotice, setShowImportNotice] = useState(false);
  const [pickedDate, setSelectedDate] = useState<CalDate>(() => bootShare.date ?? today);
  const selectedDate = diffDays(pickedDate, today) > 0 ? today : pickedDate;
  const daysFromToday = diffDays(selectedDate, today);
  const isToday = daysFromToday === 0;
  const [filmSelection, setFilmSelection] = useState({ id: bootShare.film, revision: 0 });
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

  const { list: activeList, loaded, refresh: refreshList } = useYourList();
  const iso = formatIsoDate(selectedDate);
  const dateEdits = useDateEdits(activeList.name);

  const selectHomeRegion = useCallback((region: HomeRegion) => {
    writeHomeRegion(region);
    setHomeRegion(region);
  }, []);

  // Films only: lists built before series were left out may still hold some.
  const titles = useMemo(
    () =>
      applyDateEdits(
        withCurrentCalendarNames(withoutSeries(activeList.dataset?.titles || []).films),
        dateEdits.dateEdits
      ),
    [activeList, dateEdits.dateEdits]
  );

  const titleById = useMemo(() => new Map(titles.map((t) => [t.id, t])), [titles]);

  const picks = useMemo(
    () => collect(titles, selectedDate, undefined, homeRegion),
    [titles, selectedDate, homeRegion]
  );

  // Your list's order, ahead of a shared film. The address bar names this lead.
  // A shared film keeps the link it arrived with, so its order stays its own.
  const ownOrdered = useFilmOrder(
    picks,
    filmSelection.id,
    `${activeList.name}|${iso}|${homeRegion}|${filmSelection.id ?? ''}|${filmSelection.revision}`
  );
  const { ready, sharedHere, sharedPicks, showingShared, clearShared, shareUrl } =
    useShareLink({
      boot: bootShare,
      bootIso,
      list: activeList,
      loaded,
      selectedDate,
      homeRegion,
      leadFilm: leadOf(ownOrdered.picks)?.film.id ?? null,
    });
  const sharedOrdered = useFilmOrder(sharedPicks, null, `shared|${iso}|${homeRegion}`);

  /** Show the imported list, leaving room for the import summary when rows were skipped. */
  const showNewList = useCallback(async (showCard: boolean) => {
    await refreshList();
    clearShared();
    setFilmSelection({ id: null, revision: 0 });
    setShowImportNotice(showCard);
    if (showCard) setView('card');
  }, [refreshList, clearShared]);

  // Lists live in IndexedDB. Until they load (and the link is read), the card
  // keeps its shape and the list name stays a placeholder.
  const waitingForList = !ready;

  const hasMatch = useMemo(() => exactMatchIndex(titles, homeRegion), [titles, homeRegion]);

  // Not named on the card. It only tells an empty day that the coming year still has a film.
  const nextMatch = useMemo(() => {
    if (dayFilms(picks).length > 0 || closestPick(picks)) return null;
    return findNextMatch(titles, selectedDate, 366, homeRegion);
  }, [picks, titles, selectedDate, homeRegion]);

  const sharedLoading = sharedHere?.status === 'loading';
  const cardPicks = showingShared ? sharedPicks : picks;
  const cardKey = `${showingShared ? 'shared' : activeList.name}|${iso}|${homeRegion}`;
  const ordered = showingShared ? sharedOrdered : ownOrdered;
  const cardLeadId = leadOf(ordered.picks)?.film.id ?? null;
  const cardFactKey = cardLeadId ? factOrderKey(activeList.name, iso, cardLeadId) : null;

  const canSuggestSample =
    view === 'card' && ready && !activeList.isBuiltin && !sharedHere && !leadOf(picks);
  const [sampleTitles, setSampleTitles] = useState<TitleRecord[] | null>(null);

  useEffect(() => {
    if (!canSuggestSample) {
      setSampleTitles(null);
      return;
    }

    let cancelled = false;
    void Promise.all([loadBuiltinSampleList(), loadDateEdits(SAMPLE_LIST_NAME)])
      .then(([sample, edits]) => {
        if (cancelled) return;
        const films = withoutSeries(sample.dataset?.titles ?? []).films;
        setSampleTitles(applyDateEdits(withCurrentCalendarNames(films), edits));
      })
      .catch(() => {
        // The personal list still has its usual empty-day suggestions.
      });

    return () => { cancelled = true; };
  }, [canSuggestSample]);

  const sampleSuggestion = useMemo(() => {
    if (!canSuggestSample || !sampleTitles) return null;
    const otherFilms = sampleTitles.filter((film) => !titleById.has(film.id));
    return leadOf(collect(otherFilms, selectedDate, undefined, homeRegion));
  }, [canSuggestSample, sampleTitles, titleById, selectedDate, homeRegion]);

  const selectDate = useCallback((date: CalDate, filmId?: string) => {
    if (diffDays(date, todayCalDate()) > 0) return;
    clearShared();
    setShowImportNotice(false);
    setFilmSelection((previous) =>
      filmId ? { id: filmId, revision: previous.revision + 1 } : { id: null, revision: 0 }
    );
    setSelectedDate(date);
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

  const nextFilm = ordered.nextFilm;
  const prevFilm = ordered.prevFilm;

  /** Down (positive) is the next Also film; up is the previous. */
  const shiftVertical = useCallback(
    (delta: number) => {
      if (delta > 0) nextFilm();
      else prevFilm();
    },
    [nextFilm, prevFilm]
  );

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
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !isChooserTarget(e.target)) {
        e.preventDefault();
        shiftVertical(e.key === 'ArrowDown' ? 1 : -1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, modalOpen, shiftDay, shiftVertical]);

  const handleJumpTo = (date: CalDate, filmId: string) => {
    selectDate(date, filmId);
    setView('card');
  };

  useEffect(() => {
    setInspectedFilm((current) => {
      if (!current) return current;
      return titleById.get(current.id) ?? current;
    });
  }, [titleById]);

  const listLabel = waitingForList
    ? ''
    : activeList.isBuiltin
    ? `${listDisplayName(activeList)} · add yours`
    : listDisplayName(activeList);

  return (
    <div ref={shellRef} className={`app-shell ${view === 'card' ? 'is-card' : ''}`}>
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
          ) : (
            <TitleCard
              key={cardKey}
              picks={ordered.picks}
              next={showingShared ? null : nextMatch}
              sampleSuggestion={sampleSuggestion}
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
              onShiftVertical={shiftVertical}
            />
          )}
          <DayNav
            canGoForward={!isToday}
            showExtras={!waitingForList && hasExtras(cardPicks) ? showExtras : null}
            onToggleExtras={toggleExtras}
            onShiftDay={shiftDay}
            others={waitingForList || (sharedLoading && !showingShared) ? [] : ordered.others}
            onAnother={ordered.nextFilm}
          />
        </>
      )}

      {view === 'list' && (
        <Suspense fallback={null}>
          <ListView
            list={activeList}
            titles={titles}
            homeRegion={homeRegion}
            onShowCard={() => setView('card')}
            onListBuilt={showNewList}
            onListChanged={refreshList}
            onInspect={setInspectedFilm}
            onScreen={selectedDate}
            today={today}
            onJumpTo={handleJumpTo}
          />
        </Suspense>
      )}

      {inspectedFilm && (
        <Suspense fallback={null}>
          <FilmDetailModal
            film={inspectedFilm}
            homeRegion={homeRegion}
            defaultIso={iso}
            today={today}
            onClose={() => setInspectedFilm(null)}
            onJumpTo={(date) => handleJumpTo(date, inspectedFilm.id)}
            onHideDate={dateEdits.hide}
            onShowDate={dateEdits.show}
          />
        </Suspense>
      )}
    </div>
  );
};
