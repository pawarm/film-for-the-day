import {
  type CalDate,
  canBrowseDate,
  diffDays,
  formatIsoDate,
  parseIsoDateString,
  todayCalDate,
} from './engine/calendar';
import { parseHomeRegion, type HomeRegion } from './engine/region';
import type { PickResult } from './engine/types';

const FILM_ID_RE = /^tt\d{7,}$/;

export interface ShareState {
  date: CalDate | null;
  home: HomeRegion | null;
  film: string | null;
  sealed: boolean;
  title?: string;
  year?: number;
  fallback?: 'nearby' | 'wildcard';
}

function parseShareSearch(search: string): ShareState {
  const params = new URLSearchParams(search);
  const ticketDate = params.get('d');
  let date: CalDate | null = null;
  try {
    date = parseIsoDateString(ticketDate ?? params.get('date') ?? '');
  } catch {
    // Invalid dates open on Today.
  }

  const home = date ? parseHomeRegion(params.get('home')) : null;
  const filmRaw = params.get('film')?.trim() ?? '';
  const film = date && FILM_ID_RE.test(filmRaw) ? filmRaw : null;
  const title = film ? params.get('title')?.trim() : undefined;
  const year = params.get('year') ?? '';
  const fallback = params.get('fallback');
  return {
    date,
    home,
    film,
    sealed: Boolean(ticketDate && home && !params.has('film')),
    ...(title ? { title } : {}),
    ...(title && /^\d{4}$/.test(year) ? { year: Number(year) } : {}),
    ...(film && (fallback === 'nearby' || fallback === 'wildcard') ? { fallback } : {}),
  };
}

/** The installed app starts on Today, even if its saved launch URL had a date. */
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

export function parseBootSearch(
  search: string,
  homeScreen = false,
  today = todayCalDate()
): ShareState {
  const share = parseShareSearch(search);
  const pastFilm = share.date && share.film && diffDays(share.date, today) < 0;
  if (homeScreen || (share.date && !canBrowseDate(share.date, today) && !pastFilm)) {
    return { date: null, home: null, film: null, sealed: false };
  }
  return share;
}

export function ticketSearch(date: CalDate, home: HomeRegion, pick?: PickResult): string {
  const params = new URLSearchParams({ d: formatIsoDate(date), home: home.toLowerCase() });
  if (pick) {
    params.set('film', pick.film.id);
    params.set('title', pick.film.title);
    if (pick.film.year) params.set('year', String(pick.film.year));
    if (pick.kind === 'nearby' || pick.kind === 'wildcard') params.set('fallback', pick.kind);
  }
  return `?${params}`;
}

/** Keep today's ordinary launch URL date-free for home-screen installs. */
export function liveShareSearch(date: CalDate, today: CalDate, film?: string): string {
  if (diffDays(date, today) === 0) return '';
  const params = new URLSearchParams({ date: formatIsoDate(date) });
  if (film) params.set('film', film);
  return `?${params}`;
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
