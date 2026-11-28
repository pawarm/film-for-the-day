import {
  addDays,
  diffDays,
  holidayOn,
  isValidCalDate,
  MONTHS,
  parseMmdd,
  weekdayMon0,
  type CalDate,
} from './pick';
import type { DateEntry } from './types';

const KIND_LABELS: Record<string, string> = {
  premiere: 'World premiere',
  release_pl: 'Polish premiere',
  release_us: 'US premiere',
  release_gb: 'UK premiere',
  release_imdb: 'Premiere (IMDb)',
  birth: 'Birth',
  death: 'Death',
  story: 'Story',
  event: 'Event',
  thematic: 'Theme',
  holiday: 'Holiday',
};

/** A date kind as people read it, e.g. "release_us" → "US premiere". */
export function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind.replace(/_/g, ' ');
}

const HOLIDAY_LABELS: Record<string, string> = {
  new_year: "New Year's Day",
  new_year_eve: "New Year's Eve",
  christmas_eve: 'Christmas Eve',
  midsummer_eve: 'Midsummer Eve',
  monday: 'Every Monday',
};

/** A movable holiday as people read it, e.g. "midsummer_eve" → "Midsummer Eve". */
export function holidayLabel(name: string): string {
  if (HOLIDAY_LABELS[name]) return HOLIDAY_LABELS[name];
  const words = name.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "30 Aug", or "30 Aug 2027" when the year differs from `relativeTo`. */
export function shortDayMonth(d: CalDate, relativeTo?: CalDate): string {
  const base = `${d.day} ${MONTHS[d.month].slice(0, 3)}`;
  return relativeTo && relativeTo.year !== d.year ? `${base} ${d.year}` : base;
}

/** "30 August 2027". */
export function longDate(d: CalDate): string {
  return `${d.day} ${MONTHS[d.month]} ${d.year}`;
}

/**
 * The first day on or after `from` when this date comes round again: the same
 * day and month for a fixed date, the holiday's date that year for a movable one.
 * 29 February waits for the next leap year. Null when the date can't be placed.
 */
export function nextOccurrence(item: DateEntry, from: CalDate): CalDate | null {
  if (item.holiday_name) {
    if (item.holiday_name === 'monday') {
      return addDays(from, (7 - weekdayMon0(from)) % 7);
    }
    for (let year = from.year; year <= from.year + 1; year++) {
      const d = holidayOn(item.holiday_name, year);
      if (d && diffDays(d, from) >= 0) return d;
    }
    return null;
  }

  const [month, day] = parseMmdd(item.date);
  if (!month || !day) return null;
  // Up to 8 years covers 29 February across a skipped century leap year.
  for (let year = from.year; year <= from.year + 8; year++) {
    if (!isValidCalDate(year, month, day)) continue;
    const d = { year, month, day };
    if (diffDays(d, from) >= 0) return d;
  }
  return null;
}
