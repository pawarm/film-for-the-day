import { useCallback, useEffect, useState } from 'react';
import { readPref, writePref } from './prefs';

/** A local calendar day is revealed once, across lists and browser tabs. */
export function useDailyReveal(todayIso: string) {
  const [revealedDay, setRevealedDay] = useState(() => readPref('revealedDay'));

  useEffect(() => {
    const sync = () => setRevealedDay(readPref('revealedDay'));
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const reveal = useCallback(
    (applyUpdate: (update: () => void) => void = (update) => update()) => {
      // Save before animating, so reloading immediately keeps the reveal.
      writePref('revealedDay', todayIso);
      applyUpdate(() => setRevealedDay(todayIso));
    },
    [todayIso]
  );

  return { revealed: revealedDay === todayIso, reveal };
}
