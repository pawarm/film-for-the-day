import {
  type CalDate,
  diffDays,
  fmtDmy,
  holidayOn,
  isValidCalDate,
  MONTHS,
  nextFriday13th,
  parseMmdd,
  weekdayMon0,
  WEEKDAYS,
} from './calendar';
import { countryFromRelease, isReleaseKind } from './region';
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

/**
 * A day button in the strip or the date picker, as a screen reader says it:
 * "Thursday 3 December 2026, today". Most days have a film, so only a day without one
 * says so. Leave hasFilm out while that isn't known, or for a day that can't be picked.
 */
export function dayButtonLabel(
  date: CalDate,
  { isToday, hasFilm }: { isToday: boolean; hasFilm?: boolean }
): string {
  const day = `${WEEKDAYS[weekdayMon0(date)]} ${fmtDmy(date.day, date.month, date.year)}`;
  return [day, isToday && 'today', hasFilm === false && 'no film'].filter(Boolean).join(', ');
}

/** A date kind as people read it, e.g. "release_us" → "US premiere". */
export function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind.replace(/_/g, ' ');
}

/** Places named with "the": "in the United States", not "in United States". */
const THE_PLACES =
  /^(united states|united kingdom|soviet union|netherlands|czech republic|philippines|united arab emirates)$/i;
/** Festivals, cinemas and conventions: you premiere "at" them, not "in". */
const VENUE =
  /festival|biennale|berlinale|theatre|theater|cinema|imax|odeon|expo\b|comic-con|awards/i;

/**
 * "World premiere (2017 Toronto International Film Festival)" → "World premiere
 * at the 2017 Toronto International Film Festival"; "(Japan)" → "in Japan".
 * Text in another shape is returned as it came.
 */
export function premierePhrase(text: string): string {
  const m = /^World premiere \((.+)\)$/.exec(text.trim());
  if (!m) return text;
  const place = m[1].trim();
  if (VENUE.test(place)) {
    // "Grauman's Egyptian Theatre" already says whose; others take "the".
    const article = /^the\b|'s\b/i.test(place) ? '' : 'the ';
    return `World premiere at ${article}${place}`;
  }
  return `World premiere in ${THE_PLACES.test(place) ? 'the ' : ''}${place}`;
}

/** Country codes named in a premiere line, so a world premiere in the US is the US one. */
const MARKET_IN_TEXT: Array<[RegExp, string]> = [
  [
    /united states|\bUSA\b|\bU\.S\.A\.?\b|\bU\.S\.?\b|new york|los angeles|hollywood|beverly hills/i,
    'US',
  ],
  [/united kingdom|\bUK\b|great britain|england|scotland|wales|\blondon\b/i, 'GB'],
  [/poland|polska|warsaw|warszawa/i, 'PL'],
];

/**
 * The market a premiere belongs to: its country code, or a key of its own when
 * it is a festival or an unnamed world premiere. Same-day duplicates share a key.
 */
export function premiereMarket(item: DateEntry): string {
  const country = countryFromRelease(item);
  if (country) return country;
  const desc = (item.description || '').trim();
  const place = /^World premiere \((.+?)\)/.exec(desc)?.[1]?.trim() ?? desc;
  if (place && VENUE.test(place)) return `venue:${place.toLowerCase()}`;
  for (const [re, code] of MARKET_IN_TEXT) {
    if (re.test(desc)) return code;
  }
  return item.kind === 'premiere' ? `premiere:${desc.toLowerCase()}` : `other:${item.kind}`;
}

/**
 * Same-day premieres that describe the same market: "World premiere in the
 * United States" and "US premiere" on 15 February. Festival dates stay their own.
 */
export function premiereDupKey(item: DateEntry): string | null {
  if (!isReleaseKind(item.kind)) return null;
  return `${item.date ?? ''}|${item.year ?? ''}|${premiereMarket(item)}`;
}

const HOLIDAY_LABELS: Record<string, string> = {
  new_year: "New Year's Day",
  new_year_eve: "New Year's Eve",
  christmas_eve: 'Christmas Eve',
  midsummer_eve: 'Midsummer Eve',
  friday_13th: 'Friday the 13th',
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
    if (item.holiday_name === 'friday_13th') return nextFriday13th(from);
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
