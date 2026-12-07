import { useCallback, useEffect, useRef, useState } from 'react';
import type { TitleRecord } from './engine/types';
import { loadSharedFilm } from './sharedFilm';
import type { ShareState } from './urlState';

/** The film from a link whose list isn't here, fetched on its own. */
export interface SharedFilm {
  status: 'loading' | 'ready';
  /** The day the link opened on; leaving it leaves the shared film. */
  iso: string;
  /** What's known so far; while loading it fills in part by part. */
  film: TitleRecord | null;
  fallback?: ShareState['fallback'];
  /** Parts still on their way, drawn as placeholder lines. */
  pending: { credits: boolean; facts: boolean };
}

const NOTHING_PENDING = { credits: false, facts: false };

/**
 * A shared film: opened once from a link, shown only on the day it opened,
 * and dropped (with its fetch stopped) as soon as you move on.
 */
export function useSharedFilm(iso: string) {
  const [shared, setShared] = useState<SharedFilm | null>(null);
  const sharedAbort = useRef<AbortController | null>(null);

  const openSharedFilm = useCallback(
    (id: string, openedIso: string, fallback?: ShareState['fallback']) => {
      const controller = new AbortController();
      sharedAbort.current = controller;
      setShared({
        status: 'loading',
        iso: openedIso,
        film: null,
        fallback,
        pending: { credits: true, facts: true },
      });
      // Moved on while it loaded (another day): leave it.
      const stillHere = (current: SharedFilm | null): current is SharedFilm =>
        current !== null && current.iso === openedIso && current.status === 'loading';
      loadSharedFilm(
        id,
        ({ film, pending }) =>
          setShared((current) => (stillHere(current) ? { ...current, film, pending } : current)),
        controller.signal
      )
        .catch(() => null)
        .then((film) =>
          setShared((current) =>
            stillHere(current)
              ? { ...current, status: 'ready', film, pending: NOTHING_PENDING }
              : current
          )
        );
    },
    []
  );

  const clearShared = useCallback(() => setShared(null), []);

  const restoreShared = useCallback((film: SharedFilm) => {
    sharedAbort.current?.abort();
    setShared(film);
  }, []);

  // Leaving the shared film stops fetching it.
  useEffect(() => {
    if (!shared) sharedAbort.current?.abort();
  }, [shared]);

  // Leaving the shared day leaves the shared film for good.
  useEffect(() => {
    if (shared && shared.iso !== iso) setShared(null);
  }, [shared, iso]);

  /** A shared film shows only on the day its link opened. */
  const sharedHere = shared !== null && shared.iso === iso ? shared : null;

  return { sharedHere, openSharedFilm, clearShared, restoreShared };
}
