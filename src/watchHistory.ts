import { parseIsoDateString } from './engine/calendar';
import type { PickResult } from './engine/types';

export interface WatchedDay {
  kind: 'watched-day';
  version: 1;
  date: string;
  watchedAt: number;
  pick: PickResult;
  source?: string;
  shareUrl: string;
}

export interface WatchHistory {
  seenFilms: Record<string, string>;
  watchedDays: Record<string, WatchedDay>;
}

export function isStoredPick(pick: PickResult | undefined): pick is PickResult {
  return (
    typeof pick?.film?.id === 'string' &&
    typeof pick.film.title === 'string' &&
    Array.isArray(pick.film.dates) &&
    Array.isArray(pick.reasons) &&
    (pick.reasons.length > 0 || pick.kind === 'wildcard') &&
    pick.reasons.every(
      (reason) =>
        reason &&
        typeof reason.kind === 'string' &&
        typeof reason.text === 'string' &&
        Number.isFinite(reason.delta)
    )
  );
}

/** Old marks are plain film titles. Completed screenings carry their card too. */
export function parseWatchedDay(raw: string, filmId: string): WatchedDay | null {
  try {
    const record = JSON.parse(raw) as WatchedDay;
    if (
      record?.kind !== 'watched-day' ||
      record.version !== 1 ||
      typeof record.date !== 'string' ||
      !Number.isFinite(record.watchedAt) ||
      !isStoredPick(record.pick) ||
      record.pick.film.id !== filmId ||
      typeof record.shareUrl !== 'string'
    )
      return null;
    parseIsoDateString(record.date);
    return record;
  } catch {
    return null;
  }
}
