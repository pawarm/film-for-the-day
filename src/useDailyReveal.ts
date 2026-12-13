import { useCallback, useEffect, useState } from 'react';
import type { PickResult } from './engine/types';
import { readPref, writePref } from './prefs';
import { isStoredPick } from './watchHistory';

export interface OpenedFilm {
  pick: PickResult;
  source?: string;
  shareUrl: string;
}

interface OpenedDay extends OpenedFilm {
  date: string;
}

function readOpenedDay(): OpenedDay | null {
  try {
    const record = JSON.parse(readPref('openedFilm') ?? 'null') as OpenedDay | null;
    if (
      record &&
      typeof record.date === 'string' &&
      typeof record.shareUrl === 'string' &&
      isStoredPick(record.pick)
    ) {
      return record;
    }
  } catch {
    // Older versions only recorded the date of the reveal.
  }
  return null;
}

/** A local calendar day is revealed once, across lists and browser tabs. */
export function useDailyReveal(todayIso: string) {
  const [revealedDay, setRevealedDay] = useState(() => readPref('revealedDay'));
  const [opened, setOpened] = useState(readOpenedDay);

  useEffect(() => {
    const sync = () => {
      setOpened(readOpenedDay());
      setRevealedDay(readPref('revealedDay'));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const remember = useCallback(
    (film: OpenedFilm | null) => {
      const record = film ? { ...film, date: todayIso } : null;
      writePref('openedFilm', record ? JSON.stringify(record) : null);
      setOpened(record);
    },
    [todayIso]
  );

  const reveal = useCallback(
    (film: OpenedFilm, applyUpdate: (update: () => void) => void = (update) => update()) => {
      // Save the card before animating, so an immediate reload opens the same film.
      const existing = readOpenedDay();
      const record = existing?.date === todayIso ? existing : { ...film, date: todayIso };
      writePref('openedFilm', JSON.stringify(record));
      writePref('revealedDay', todayIso);
      applyUpdate(() => {
        setOpened(record);
        setRevealedDay(todayIso);
      });
    },
    [todayIso]
  );

  // Keep the opened pick pinned while it is sealed, including across reloads.
  const sealedDay = `sealed:${todayIso}`;
  const resealed = revealedDay === sealedDay;
  const reset = () => {
    writePref('revealedDay', sealedDay);
    setRevealedDay(sealedDay);
  };

  const openedFilm = opened?.date === todayIso ? opened : null;
  return {
    revealed: !resealed && (revealedDay === todayIso || openedFilm !== null),
    resealed,
    openedFilm,
    remember,
    reveal,
    reset,
  };
}
