/**
 * Dates for a film: next first, duplicate premieres collapsed. Trivia from the
 * credits is left out.
 */
import { type CalDate, diffDays } from './calendar';
import { nextOccurrence, premiereDupKey, premiereMarket } from './dateLabels';
import { isKeptDate, representativeDate } from './judgment';
import { dateVisibleInRegion, type HomeRegion } from './region';
import type { DateEntry, TitleRecord } from './types';

export interface DateSheetRow {
  items: DateEntry[];
  /** The date shown on the row: the strongest wording of a collapsed group. */
  item: DateEntry;
  next: CalDate | null;
  daysAway: number;
  primary: boolean;
  /** True when every date in the row is hidden. */
  hidden: boolean;
}

function releaseDayKey(item: DateEntry): string | null {
  return item.date && item.year ? `${item.date}|${item.year}` : null;
}

function isUnplacedImdbDate(item: DateEntry): boolean {
  if (item.kind !== 'release_imdb' || item.country) return false;
  const description = item.description?.trim();
  return (
    !description ||
    /^(?:nationwide )?premiere date according to IMDb(?: \d{1,2} [a-z]+ \d{4})?\.?$/i.test(
      description
    )
  );
}

function collapseDates(dates: DateEntry[]): DateEntry[][] {
  // An IMDb date with no place can back up one release on the same full date.
  // Check all markets first so a regional filter cannot turn ambiguity into a match.
  const releaseByDay = new Map<string, string | null>();
  for (const item of dates) {
    const key = premiereDupKey(item);
    const day = releaseDayKey(item);
    if (!key || !day || item.kind === 'release_imdb') continue;
    const current = releaseByDay.get(day);
    const venue = premiereMarket(item).startsWith('venue:');
    releaseByDay.set(day, !venue && (current === undefined || current === key) ? key : null);
  }

  const groups: DateEntry[][] = [];
  const byKey = new Map<string, number>();
  for (const d of dates) {
    const day = releaseDayKey(d);
    const corroborated = day && isUnplacedImdbDate(d) ? releaseByDay.get(day) : null;
    const key = corroborated ?? premiereDupKey(d);
    if (key) {
      const idx = byKey.get(key);
      if (idx !== undefined) {
        groups[idx].push(d);
        continue;
      }
      byKey.set(key, groups.length);
    }
    groups.push([d]);
  }
  return groups;
}

/**
 * Rows for the All dates sheet: dates that count where you live, duplicate
 * premieres folded, soonest first.
 */
export function dateSheetRows(
  film: TitleRecord,
  from: CalDate,
  region: HomeRegion
): DateSheetRow[] {
  const kept = (film.dates || []).filter((d) => isKeptDate(d, film));
  return collapseDates(kept)
    .map((items) => items.filter((d) => dateVisibleInRegion(d, region)))
    .filter((items) => items.length > 0)
    .map((items) => {
      const item = representativeDate(items);
      const next = nextOccurrence(item, from);
      return {
        items,
        item,
        next,
        daysAway: next ? diffDays(next, from) : Infinity,
        primary: true,
        hidden: items.every((d) => d.hidden),
      };
    })
    .sort((a, b) => a.daysAway - b.daysAway);
}

/**
 * How many date rows the detail sheet is showing. Same rules as the sheet:
 * dates that count where you live, duplicate premieres folded into one row,
 * hidden rows left out. The films list uses this, so the two numbers agree
 * before and after a row is hidden.
 */
export function shownDateCount(film: TitleRecord, from: CalDate, region: HomeRegion): number {
  return dateSheetRows(film, from, region).filter((row) => !row.hidden).length;
}
