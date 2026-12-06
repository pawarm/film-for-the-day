import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

interface FilmDetailEntry {
  visit: number;
  filmId: string;
  scrollY: number;
}

/** Give a film sheet its own Back step while keeping the daily card’s URL. */
export function useFilmDetailHistory(libraryVisible: boolean, showLibrary: () => void) {
  const [filmId, setFilmId] = useState<string | null>(null);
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
        showLibrary();
        setFilmId(entry.filmId);
      } else {
        setFilmId(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [showLibrary, visit]);

  useLayoutEffect(() => {
    if (filmId !== null || scrollY.current === null) return;
    if (libraryVisible) window.scrollTo({ top: scrollY.current, behavior: 'instant' });
    scrollY.current = null;
  }, [filmId, libraryVisible]);

  const openFilmDetails = (id: string) => {
    if (window.history.state?.filmDetail?.visit === visit) return;
    scrollY.current = window.scrollY;
    const entry: FilmDetailEntry = { visit, filmId: id, scrollY: scrollY.current };
    window.history.pushState({ ...window.history.state, filmDetail: entry }, '');
    setFilmId(id);
  };

  const closeFilmDetails = useCallback(() => {
    if (closing.current || window.history.state?.filmDetail?.visit !== visit) return;
    closing.current = true;
    window.history.back();
  }, [visit]);

  return { filmId, openFilmDetails, closeFilmDetails };
}
