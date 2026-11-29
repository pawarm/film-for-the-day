import { type CalDate, formatIsoDate, parseIsoDateString } from './engine/calendar';

const LIST_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/i;
const FINGERPRINT_RE = /^[a-z0-9]{1,12}$/;
const FILM_ID_RE = /^tt\d{7,}$/;

export interface ShareState {
  date: CalDate | null;
  /** `list`: only on links made when a browser could hold several. */
  list: string | null;
  /** `v`: which films the list held, so another browser's list isn't taken for it. */
  fingerprint: string | null;
  /** `film`: the film the card led with when the link was copied. */
  film: string | null;
}

/** What a link adds to the day. */
export interface ShareExtras {
  fingerprint?: string | null;
  film?: string | null;
}

/**
 * Reads `date`, `v` (which films the list held), `film`, and `list` from a
 * query string (`?date=…` or without `?`). `list` is only on links made when
 * a browser could hold several. Anything malformed reads as null, so a bad
 * date simply opens on today.
 */
export function parseShareSearch(search: string): ShareState {
  const q = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(q);

  let date: CalDate | null = null;
  const dateRaw = (params.get('date') || '').trim();
  if (dateRaw) {
    try {
      date = parseIsoDateString(dateRaw);
    } catch {
      date = null;
    }
  }

  const listRaw = (params.get('list') || '').trim().toLowerCase();
  const list = LIST_NAME_RE.test(listRaw) ? listRaw : null;
  const vRaw = (params.get('v') || '').trim().toLowerCase();
  const fingerprint = FINGERPRINT_RE.test(vRaw) ? vRaw : null;
  const filmRaw = (params.get('film') || '').trim();
  const film = FILM_ID_RE.test(filmRaw) ? filmRaw : null;
  return { date, list, fingerprint, film };
}

/** Canonical query for a day: the date, then `v` and `film` when given. */
export function buildShareSearch(date: CalDate, extras: ShareExtras = {}): string {
  const params = new URLSearchParams();
  params.set('date', formatIsoDate(date));
  if (extras.fingerprint) params.set('v', extras.fingerprint);
  if (extras.film) params.set('film', extras.film);
  return `?${params.toString()}`;
}

export function shareHref(
  location: { origin: string; pathname: string; hash: string },
  date: CalDate,
  extras: ShareExtras = {}
): string {
  return `${location.origin}${location.pathname}${buildShareSearch(date, extras)}${location.hash}`;
}

/** Keeps the address bar in sync without adding a history entry per day. */
export function replaceShareSearch(
  location: { pathname: string; search: string; hash: string },
  history: { replaceState(data: unknown, unused: string, url: string): void },
  search: string
): void {
  if (location.search === search) return;
  history.replaceState(null, '', `${location.pathname}${search}${location.hash}`);
}
