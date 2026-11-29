/**
 * All dates for a film: next first, duplicate premieres collapsed, crew dates
 * marked so they can sit apart from the reason to watch.
 */
import { type CalDate, diffDays } from './calendar';
import { nextOccurrence, premiereDupKey } from './dateLabels';
import { isPrimaryDate, representativeDate } from './judgment';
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
  const visible = (film.dates || []).filter((d) => dateVisibleInRegion(d, region));
  return collapseDates(visible)
    .map((items) => {
      const item = representativeDate(items);
      const next = nextOccurrence(item, from);
      return {
        items,
        item,
        next,
        daysAway: next ? diffDays(next, from) : Infinity,
        primary: items.some((d) => isPrimaryDate(d, film)),
        hidden: items.every((d) => d.hidden),
      };
    })
    .sort((a, b) => a.daysAway - b.daysAway);
}
