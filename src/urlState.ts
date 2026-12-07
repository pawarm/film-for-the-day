import {
  type CalDate,
  canBrowseDate,
  diffDays,
  formatIsoDate,
  parseIsoDateString,
  todayCalDate,
} from './engine/calendar';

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
  fallback?: 'nearby' | 'wildcard';
}

/** What a link adds to the day. */
export interface ShareExtras {
  fingerprint?: string | null;
  film?: string | null;
  fallback?: ShareState['fallback'];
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
  const fallback = params.get('fallback');
  return {
    date,
    list,
    fingerprint,
    film,
    ...(date && film && (fallback === 'nearby' || fallback === 'wildcard') ? { fallback } : {}),
  };
}

/**
 * True when this page is the installed home-screen app, not a browser tab.
 * iOS sets `navigator.standalone`; others match `display-mode`.
 */
export function isHomeScreenApp(
  env: { standalone?: boolean; displayStandalone?: boolean } = homeScreenEnv()
): boolean {
  return Boolean(env.standalone || env.displayStandalone);
}

function homeScreenEnv(): { standalone?: boolean; displayStandalone?: boolean } {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return {
    standalone: nav.standalone,
    displayStandalone:
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches,
  };
}

/**
 * The day and film the page should open on. A home-screen icon keeps the URL
 * that was showing when it was saved, so that date is ignored and the card
 * starts on today. Links outside the archive also open on today and discard the linked
 * film. A film without a date is ignored.
 */
export function parseBootSearch(
  search: string,
  homeScreen = false,
  today = todayCalDate()
): ShareState {
  const share = parseShareSearch(search);
  if (homeScreen || (share.date && !canBrowseDate(share.date, today))) {
    return { date: null, list: null, fingerprint: null, film: null };
  }
  if (!share.date) {
    return { ...share, film: null };
  }
  return share;
}

/** Canonical query for a day: the date, then `v` and `film` when given. */
export function buildShareSearch(date: CalDate, extras: ShareExtras = {}): string {
  const params = new URLSearchParams();
  params.set('date', formatIsoDate(date));
  if (extras.fingerprint) params.set('v', extras.fingerprint);
  if (extras.film) params.set('film', extras.film);
  if (extras.film && extras.fallback) params.set('fallback', extras.fallback);
  return `?${params.toString()}`;
}

export function shareHref(
  location: { origin: string; pathname: string; hash: string },
  date: CalDate,
  extras: ShareExtras = {}
): string {
  return `${location.origin}${location.pathname}${buildShareSearch(date, extras)}${location.hash}`;
}

/**
 * What the address bar shows while you look at a day. Today has no `date`, so
 * saving the page to the home screen is not stuck on it. Copy link still uses
 * `buildShareSearch`, which always names the day.
 */
export function liveShareSearch(date: CalDate, today: CalDate, extras: ShareExtras = {}): string {
  if (diffDays(date, today) === 0) return '';
  return buildShareSearch(date, extras);
}

/** Keeps the address bar in sync without adding a history entry per day. */
export function replaceShareSearch(
  location: { pathname: string; search: string; hash: string },
  history: { state?: unknown; replaceState(data: unknown, unused: string, url: string): void },
  search: string
): void {
  if (location.search === search) return;
  history.replaceState(history.state ?? null, '', `${location.pathname}${search}${location.hash}`);
}
