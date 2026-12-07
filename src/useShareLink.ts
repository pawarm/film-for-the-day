import { useEffect, useMemo, useState } from 'react';
import { type CalDate, formatIsoDate, todayCalDate } from './engine/calendar';
import type { HomeRegion } from './engine/region';
import type { StoredList } from './engine/storage';
import { listFingerprint, missingLinkedList } from './linkedList';
import { sharedFilmPicks } from './sharedFilm';
import { liveShareSearch, replaceShareSearch, shareHref, type ShareState } from './urlState';
import { useSharedFilm } from './useSharedFilm';

function fingerprintOf(list: StoredList): string {
  return listFingerprint(list.dataset?.titles ?? list.titles);
}

interface ShareLinkInput {
  /** The link the page opened with. */
  boot: ShareState;
  /** The day the page opened on. */
  bootIso: string;
  list: StoredList;
  /** The list has loaded, so the link can be checked against it. */
  loaded: boolean;
  selectedDate: CalDate;
  homeRegion: HomeRegion;
  /** The film the card leads with. Null on a day with none. Written into the address bar. */
  leadFilm: string | null;
  leadFallback?: ShareState['fallback'];
}

/**
 * Links in and out: reads the link the page opened with once the list has
 * loaded (a film from another list is fetched on its own), keeps the address
 * bar on the day (except today) and lead film, and makes the link "Copy link"
 * copies.
 */
export function useShareLink({
  boot,
  bootIso,
  list,
  loaded,
  selectedDate,
  homeRegion,
  leadFilm,
  leadFallback,
}: ShareLinkInput) {
  const iso = formatIsoDate(selectedDate);
  const { sharedHere, openSharedFilm, clearShared, restoreShared } = useSharedFilm(iso);
  /**
   * The opening link has been checked against your list. Until then the card
   * keeps its shape and names no film.
   */
  const [ready, setReady] = useState(false);
  const fingerprint = useMemo(() => fingerprintOf(list), [list]);

  // Once, on opening: a link to a film from another list (or the same name with
  // other films) fetches that film; the list on screen stays yours. The shared
  // film and `ready` land in the same render, so your card never flashes first.
  useEffect(() => {
    if (!loaded || ready) return;
    const missing = missingLinkedList(boot, { name: list.name, fingerprint });
    if (missing && boot.film) openSharedFilm(boot.film, bootIso, boot.fallback);
    setReady(true);
  }, [loaded, ready, boot, bootIso, list.name, fingerprint, openSharedFilm]);

  // The address bar follows the day and the film on the card, and which films
  // the list held — except on today, which has no date in the query, so a
  // home-screen save is not pinned to it. While a shared film shows, it keeps
  // the link as it came, so a reload opens it again.
  useEffect(() => {
    if (!ready || sharedHere) return;
    const syncAddress = () => {
      replaceShareSearch(
        window.location,
        window.history,
        liveShareSearch(selectedDate, todayCalDate(), {
          fingerprint,
          film: leadFilm,
          fallback: leadFallback,
        })
      );
    };
    syncAddress();
    window.addEventListener('popstate', syncAddress);
    return () => window.removeEventListener('popstate', syncAddress);
  }, [ready, sharedHere, selectedDate, fingerprint, leadFilm, leadFallback]);

  const sharedPicks = useMemo(
    () =>
      sharedHere?.film
        ? sharedFilmPicks(sharedHere.film, selectedDate, homeRegion, sharedHere.fallback)
        : [],
    [sharedHere, selectedDate, homeRegion]
  );
  /** The shared film has something on this day (so far): it takes the card. */
  const showingShared = sharedPicks.length > 0;

  // Nothing for this day, or the fetch found no film: the card is yours again.
  useEffect(() => {
    if (sharedHere?.status === 'ready' && sharedPicks.length === 0) clearShared();
  }, [sharedHere, sharedPicks, clearShared]);

  /**
   * Copy link. Always names this day and lead film. On today that is more than
   * the address bar, which leaves the date out so a home-screen save is not
   * stuck on it. A shared film passes on its own link as it came.
   */
  const shareUrl = sharedHere
    ? window.location.href
    : shareHref(window.location, selectedDate, {
        fingerprint,
        film: leadFilm,
        fallback: leadFallback,
      });

  return { ready, sharedHere, sharedPicks, showingShared, clearShared, restoreShared, shareUrl };
}
