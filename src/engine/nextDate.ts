import { holidayLabel, kindLabel, nextOccurrence } from './dateLabels';
import { type CalDate, diffDays, formatIsoDate } from './calendar';
import { scoreItem } from './scoring';
import { dateVisibleInRegion, isReleaseKind, type HomeRegion } from './region';
import type { DateEntry, TitleRecord } from './types';

export interface NextFilmDate {
  date: CalDate;
  /** 0 when the date falls on `from` itself. */
  daysAway: number;
  /** The date that comes round then; the strongest one when several share the day. */
  item: DateEntry;
  /** How strongly that date picks the film, as on the card: ties on a day sort by it. */
  score: number;
}

/**
 * The first day on or after `from` that can pick this film: its hidden dates and
 * dates that don't count where you live are skipped, as on the card. Null when
 * the film has no such date.
 */
export function nextFilmDate(
  film: TitleRecord,
  from: CalDate,
  region: HomeRegion
): NextFilmDate | null {
  let best: NextFilmDate | null = null;
  for (const item of film.dates || []) {
    if (item.hidden || !dateVisibleInRegion(item, region)) continue;
    const date = nextOccurrence(item, from);
    if (!date) continue;
    const daysAway = diffDays(date, from);
    if (best && daysAway > best.daysAway) continue;
    // A movable holiday has no fixed date of its own; score it on the day it falls.
    const placed = item.holiday_name ? { ...item, date: formatIsoDate(date).slice(5) } : item;
    const score = scoreItem(placed, date, 0, region);
    if (!best || daysAway < best.daysAway || score > best.score) {
      best = { date, daysAway, item, score };
    }
  }
  return best;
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
