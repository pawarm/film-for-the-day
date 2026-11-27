import { formatIsoDate, parseIsoDateString, type CalDate } from './engine/pick';

const LIST_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/i;

export interface ShareState {
  date: CalDate | null;
  list: string | null;
}

/** Reads `date` and `list` from a query string (`?date=…&list=…` or without `?`). */
export function parseShareSearch(search: string): ShareState {
  const q = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(q);

  let date: CalDate | null = null;
  const dateRaw = params.get('date');
  if (dateRaw) {
    try {
      date = parseIsoDateString(dateRaw);
    } catch {
      date = null;
    }
  }

  const listRaw = (params.get('list') || '').trim().toLowerCase();
  const list = LIST_NAME_RE.test(listRaw) ? listRaw : null;
  return { date, list };
}

/** Canonical query for a day and list, always including both params. */
export function buildShareSearch(date: CalDate, list: string): string {
  const params = new URLSearchParams();
  params.set('date', formatIsoDate(date));
  params.set('list', list);
  return `?${params.toString()}`;
}

export function shareHref(
  location: { origin: string; pathname: string; hash: string },
  date: CalDate,
  list: string
): string {
  return `${location.origin}${location.pathname}${buildShareSearch(date, list)}${location.hash}`;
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
