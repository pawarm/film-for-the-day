import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { withViewTransition } from './viewTransition';

type View = 'card' | 'list' | 'settings';
type FilmView = Exclude<View, 'settings'>;
type ViewLocation = { view: FilmView; filmId?: string } | { view: 'settings'; from: FilmView };
type ViewEntry = ViewLocation & { visit: number; depth: number };

function filmId(location: ViewLocation) {
  return location.view === 'settings' ? null : (location.filmId ?? null);
}

/** Track views and film sheets in browser history while the URL names the daily card. */
export function useViewHistory(onViewChange: () => void) {
  const visit = window.performance.timeOrigin;
  // Reloads start on the card, even when the previous visit left a view in history.state.
  const root = useMemo<ViewEntry>(() => ({ visit, view: 'card', depth: 0 }), [visit]);
  const [entry, setEntry] = useState(root);
  const [libraryOpened, setLibraryOpened] = useState(false);
  const current = useRef(root);
  const shown = useRef(root);
  const scrollPositions = useRef([0]);
  const goingBack = useRef(false);
  const filmDetailsTrigger = useRef<HTMLButtonElement | null>(null);

  const rememberScroll = useCallback(() => {
    scrollPositions.current[shown.current.depth] = window.scrollY;
  }, []);

  const showEntry = useCallback(
    (next: ViewEntry) => {
      const previous = current.current;
      current.current = next;
      const apply = () => {
        // A second Back or Forward can arrive before the first transition updates the view.
        if (current.current !== next) return;
        if (shown.current.view !== next.view) onViewChange();
        if (next.view === 'list') setLibraryOpened(true);
        setEntry(next);
      };
      if (filmId(next)) withViewTransition('sheet', apply);
      else if (shown.current.view !== next.view) {
        withViewTransition(next.depth > previous.depth ? 'page-open' : 'page-close', apply);
      } else apply();
    },
    [onViewChange]
  );

  useEffect(() => {
    // The incoming view may have a different height. Scroll after React renders it.
    const history = window.history;
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    const onPopState = (event: PopStateEvent) => {
      goingBack.current = false;
      rememberScroll();
      const next: ViewEntry | undefined = event.state?.filmForTheDayView;
      showEntry(next?.visit === visit ? next : root);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      history.scrollRestoration = previousRestoration;
    };
  }, [rememberScroll, root, showEntry, visit]);

  useLayoutEffect(() => {
    if (shown.current === entry) return;
    shown.current = entry;
    window.scrollTo({ top: scrollPositions.current[entry.depth] ?? 0, behavior: 'instant' });
  }, [entry]);

  const pushEntry = useCallback(
    (location: ViewLocation, trigger?: HTMLButtonElement) => {
      if (goingBack.current || shown.current !== current.current) return;
      if (trigger) filmDetailsTrigger.current = trigger;
      rememberScroll();
      const depth = current.current.depth + 1;
      const next = { ...location, visit, depth };
      const history = window.history;
      history.pushState({ ...history.state, filmForTheDayView: next }, '');
      // Pushing a new entry discards the old Forward stack.
      scrollPositions.current.length = depth;
      scrollPositions.current.push(filmId(next) ? window.scrollY : 0);
      showEntry(next);
    },
    [rememberScroll, showEntry, visit]
  );

  const goBack = useCallback((steps: number) => {
    if (goingBack.current || steps < 1 || steps > current.current.depth) return;
    goingBack.current = true;
    window.history.go(-steps);
  }, []);

  const navigate = useCallback(
    (view: View) => {
      const previous = current.current;
      if (view === 'card') goBack(previous.depth);
      else if (view === previous.view || filmId(previous)) return;
      else if (view === 'list') {
        if (previous.view === 'settings' && previous.from === 'list') goBack(1);
        else pushEntry({ view });
      } else if (previous.view !== 'settings') {
        pushEntry({ view, from: previous.view });
      }
    },
    [goBack, pushEntry]
  );

  const openFilmDetails = (id: string, trigger: HTMLButtonElement) => {
    const location = current.current;
    if (location.view === 'settings' || location.filmId) return;
    pushEntry({ view: location.view, filmId: id }, trigger);
  };

  const closeFilmDetails = useCallback(() => {
    if (filmId(current.current)) goBack(1);
  }, [goBack]);

  return {
    view: entry.view,
    libraryOpened,
    backToLibrary: entry.view === 'settings' && entry.from === 'list',
    inspectedId: filmId(entry),
    filmDetailsTrigger,
    navigate,
    openFilmDetails,
    closeFilmDetails,
  };
}
