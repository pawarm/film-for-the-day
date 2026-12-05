import { useCallback, useEffect, useState } from 'react';
import { readSeenFilms, writePref } from './prefs';

export function useSeenFilms() {
  const [seenFilms, setSeenFilms] = useState(readSeenFilms);

  useEffect(() => {
    const sync = () => setSeenFilms(readSeenFilms());
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('storage', sync);
    };
  }, []);

  // Persist before scheduling a visual transition, so an immediate reload keeps the change.
  const markSeen = useCallback((
    id: string,
    title: string,
    applyUpdate: (update: () => void) => void = (update) => update()
  ) => {
    const displayTitle = title || id;
    const saved = writePref(`seenFilm.${id}`, displayTitle);
    applyUpdate(() => setSeenFilms((films) => saved
      ? readSeenFilms()
      : Object.assign(Object.create(null), films, { [id]: displayTitle })
    ));
  }, []);

  const markUnseen = useCallback((
    id: string,
    applyUpdate: (update: () => void) => void = (update) => update()
  ) => {
    const saved = writePref(`seenFilm.${id}`, null);
    applyUpdate(() => setSeenFilms((films) => {
      if (saved) return readSeenFilms();
      const next = Object.assign(Object.create(null), films);
      delete next[id];
      return next;
    }));
  }, []);

  return { seenFilms, markSeen, markUnseen };
}
