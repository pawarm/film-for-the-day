import { useCallback, useEffect, useState } from 'react';
import { readPref, readWatchHistory, writePref } from './prefs';
import { parseWatchedDay, type WatchedDay } from './watchHistory';

type ApplyUpdate = (update: () => void) => void;
const applyImmediately: ApplyUpdate = (update) => update();

export function useSeenFilms() {
  const [history, setHistory] = useState(readWatchHistory);
  const refreshHistory = useCallback(() => setHistory(readWatchHistory()), []);

  useEffect(() => {
    window.addEventListener('storage', refreshHistory);
    return () => window.removeEventListener('storage', refreshHistory);
  }, [refreshHistory]);

  // Persist before scheduling a visual transition, so an immediate reload keeps the change.
  const markSeen = useCallback(
    (id: string, title: string, applyUpdate: ApplyUpdate = applyImmediately) => {
      const displayTitle = title || id;
      const current = readPref(`seenFilm.${id}`);
      // A repeat mark keeps the completed card stored with this film.
      const saved =
        current && parseWatchedDay(current, id) ? true : writePref(`seenFilm.${id}`, displayTitle);
      applyUpdate(() => {
        setHistory((previous) =>
          saved
            ? readWatchHistory()
            : {
                ...previous,
                seenFilms: Object.assign(Object.create(null), previous.seenFilms, {
                  [id]: displayTitle,
                }),
              }
        );
      });
    },
    []
  );

  const markUnseen = useCallback((id: string, applyUpdate: ApplyUpdate = applyImmediately) => {
    const saved = writePref(`seenFilm.${id}`, null);
    applyUpdate(() => {
      setHistory((previous) => {
        if (saved) return readWatchHistory();
        const seenFilms = Object.assign(Object.create(null), previous.seenFilms);
        delete seenFilms[id];
        const watchedDays = Object.fromEntries(
          Object.entries(previous.watchedDays).filter(([, day]) => day.pick.film.id !== id)
        );
        return { seenFilms, watchedDays };
      });
    });
  }, []);

  const finishDay = useCallback((day: WatchedDay, applyUpdate: ApplyUpdate = applyImmediately) => {
    const id = day.pick.film.id;
    // One record makes the film seen and closes the day atomically.
    const saved = writePref(`seenFilm.${id}`, JSON.stringify(day));
    applyUpdate(() => {
      setHistory((previous) =>
        saved
          ? readWatchHistory()
          : {
              seenFilms: Object.assign(Object.create(null), previous.seenFilms, {
                [id]: day.pick.film.title || id,
              }),
              watchedDays: { ...previous.watchedDays, [day.date]: day },
            }
      );
    });
  }, []);

  return { ...history, refreshHistory, markSeen, markUnseen, finishDay };
}
