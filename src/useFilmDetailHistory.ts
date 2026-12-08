import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { withViewTransition } from './viewTransition';

type FilmDetailView = 'card' | 'list';

interface FilmDetailEntry {
  visit: number;
  filmId: string;
  view: FilmDetailView;
  scrollY: number;
}

/** Give a film sheet its own Back step while keeping the daily card’s URL. */
export function useFilmDetailHistory(
  view: FilmDetailView | null,
  showView: (view: FilmDetailView) => void
) {
  const [entry, setEntry] = useState<FilmDetailEntry | null>(null);
  const scrollY = useRef<number | null>(null);
  const closing = useRef(false);
  // A reload starts on the daily card, even if the entry previously showed a sheet.
  const visit = window.performance.timeOrigin;

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const entry: FilmDetailEntry | undefined = event.state?.filmDetail;
      closing.current = false;
      if (entry?.visit === visit) {
        scrollY.current = entry.scrollY;
        withViewTransition('sheet', () => {
          showView(entry.view);
          setEntry(entry);
        });
      } else {
        withViewTransition('sheet', () => setEntry(null));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [showView, visit]);

  useLayoutEffect(() => {
    if (entry !== null || scrollY.current === null) return;
    window.scrollTo({ top: scrollY.current, behavior: 'instant' });
    scrollY.current = null;
  }, [entry]);

  const openFilmDetails = (id: string) => {
    if (!view || window.history.state?.filmDetail?.visit === visit) return;
    scrollY.current = window.scrollY;
    const entry: FilmDetailEntry = { visit, filmId: id, view, scrollY: scrollY.current };
    window.history.pushState({ ...window.history.state, filmDetail: entry }, '');
    withViewTransition('sheet', () => setEntry(entry));
  };

  const closeFilmDetails = useCallback(() => {
    if (closing.current || window.history.state?.filmDetail?.visit !== visit) return;
    closing.current = true;
    window.history.back();
  }, [visit]);

  return { filmId: entry?.view === view ? entry.filmId : null, openFilmDetails, closeFilmDetails };
}
