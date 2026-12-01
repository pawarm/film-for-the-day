import { holidayLabel, kindLabel, nextOccurrence } from './dateLabels';
import { type CalDate, diffDays, formatIsoDate } from './calendar';
import { isKeptDate, isPrimaryDate } from './judgment';
import { scoreItem } from './scoring';
import { dateVisibleInRegion, isReleaseKind, type HomeRegion } from './region';
import type { DateEntry, TitleRecord } from './types';

export interface NextFilmDate {
  date: CalDate;
  /** 0 when the date falls on `from` itself. */
  daysAway: number;
  /** The date that comes round then; the soonest reason that counts. */
  item: DateEntry;
  /** How strongly that date picks the film, as on the card. */
  score: number;
}

function betterNext(a: NextFilmDate, b: NextFilmDate, film: TitleRecord): boolean {
  const aPrimary = isPrimaryDate(a.item, film);
  const bPrimary = isPrimaryDate(b.item, film);
  if (aPrimary !== bPrimary) return aPrimary;
  if (a.daysAway !== b.daysAway) return a.daysAway < b.daysAway;
  return a.score > b.score;
}

/**
 * The next day on or after `from` that would pick this film: the soonest
 * premiere, story date, themed day, director or lead. When several fall on
 * that day, the strongest. Hidden dates, trivia, and dates that don't count
 * where you live are skipped.
 */
export function nextFilmDate(
  film: TitleRecord,
  from: CalDate,
  region: HomeRegion
): NextFilmDate | null {
  let best: NextFilmDate | null = null;
  for (const item of film.dates || []) {
    if (item.hidden || !dateVisibleInRegion(item, region)) continue;
    if (!isKeptDate(item, film)) continue;
    const date = nextOccurrence(item, from);
    if (!date) continue;
    const daysAway = diffDays(date, from);
    // A movable holiday has no fixed date of its own; score it on the day it falls.
    const placed = item.holiday_name ? { ...item, date: formatIsoDate(date).slice(5) } : item;
    const score = scoreItem(placed, date, 0, region);
    const next = { date, daysAway, item, score };
    if (!best || betterNext(next, best, film)) best = next;
  }
  return best;
}

/** Soonest first, then strongest; films with no date that counts go last. */
export function compareNextFilmDates(a: NextFilmDate | null, b: NextFilmDate | null): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  if (a.daysAway !== b.daysAway) return a.daysAway - b.daysAway;
  return b.score - a.score;
}

const SHORT_KIND_LABELS: Record<string, string> = {
  story: 'Story date',
  event: 'Historical date',
  thematic: 'Themed day',
};

/**
 * A date in a few words, for a list row: "Takashi Yamazaki born", "US premiere",
 * "Christmas Eve", "Story date".
 */
export function shortFactLabel(item: DateEntry): string {
  if ((item.kind === 'birth' || item.kind === 'death') && item.person) {
    return `${item.person} ${item.kind === 'birth' ? 'born' : 'died'}`;
  }
  if (item.release_stage === 'wide') return 'US wide release';
  if (isReleaseKind(item.kind)) return kindLabel(item.kind);
  if (item.holiday_name) return holidayLabel(item.holiday_name);
  return SHORT_KIND_LABELS[item.kind] ?? kindLabel(item.kind);
}
