import { formatIsoDate, parseIsoDateString, type CalDate } from './engine/pick';

const LIST_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/i;
const FINGERPRINT_RE = /^[a-z0-9]{1,12}$/;
const FILM_ID_RE = /^tt\d{7,}$/;

export interface ShareState {
  date: CalDate | null;
  list: string | null;
  /** `v`: which films the list held, so a same-named list elsewhere isn't taken for it. */
  fingerprint: string | null;
  /** `film`: the film the card led with when the link was copied. */
  film: string | null;
  /** The `date` as it came, when there was one but it isn't a real day: worth saying so. */
  unreadDate?: string;
}

/** What a link adds to the day and list. */
export interface ShareExtras {
  fingerprint?: string | null;
  film?: string | null;
}

/**
 * Reads `date`, `list`, `v` (list fingerprint) and `film` from a query string
 * (`?date=…&list=…` or without `?`). Anything malformed reads as null; a
 * malformed date is also kept as `unreadDate`, so the page can say it fell back.
 */
export function parseShareSearch(search: string): ShareState {
  const q = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(q);

  let date: CalDate | null = null;
  let unreadDate: string | undefined;
  const dateRaw = (params.get('date') || '').trim();
  if (dateRaw) {
    try {
      date = parseIsoDateString(dateRaw);
    } catch {
      date = null;
      unreadDate = dateRaw.slice(0, 40);
    }
  }

  const listRaw = (params.get('list') || '').trim().toLowerCase();
  const list = LIST_NAME_RE.test(listRaw) ? listRaw : null;
  const vRaw = (params.get('v') || '').trim().toLowerCase();
  const fingerprint = FINGERPRINT_RE.test(vRaw) ? vRaw : null;
  const filmRaw = (params.get('film') || '').trim();
  const film = FILM_ID_RE.test(filmRaw) ? filmRaw : null;
  return { date, list, fingerprint, film, ...(unreadDate ? { unreadDate } : {}) };
}

/** Canonical query for a day and list, always including both, then `v` and `film` when given. */
export function buildShareSearch(date: CalDate, list: string, extras: ShareExtras = {}): string {
  const params = new URLSearchParams();
  params.set('date', formatIsoDate(date));
  params.set('list', list);
  if (extras.fingerprint) params.set('v', extras.fingerprint);
  if (extras.film) params.set('film', extras.film);
  return `?${params.toString()}`;
}

export function shareHref(
  location: { origin: string; pathname: string; hash: string },
  date: CalDate,
  list: string,
  extras: ShareExtras = {}
): string {
  return `${location.origin}${location.pathname}${buildShareSearch(date, list, extras)}${location.hash}`;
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
