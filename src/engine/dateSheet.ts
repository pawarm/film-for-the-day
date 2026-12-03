/**
 * Dates for a film: next first, duplicate premieres collapsed. Trivia from the
 * credits is left out.
 */
import { type CalDate, diffDays } from './calendar';
import { nextOccurrence, premiereDupKey } from './dateLabels';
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

function collapseDates(dates: DateEntry[]): DateEntry[][] {
  const groups: DateEntry[][] = [];
  const byKey = new Map<string, number>();
  for (const d of dates) {
    const key = premiereDupKey(d);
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
  const visible = (film.dates || []).filter(
    (d) => dateVisibleInRegion(d, region) && isKeptDate(d, film)
  );
  return collapseDates(visible)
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
