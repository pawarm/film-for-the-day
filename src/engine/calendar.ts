/**
 * Calendar maths without time zones: dates as plain year/month/day, day
 * arithmetic, parsing and formatting, anniversaries, and movable holidays.
 */
import type { DateEntry } from './types';

export const MONTHS: Record<number, string> = {
  1: 'January',
  2: 'February',
  3: 'March',
  4: 'April',
  5: 'May',
  6: 'June',
  7: 'July',
  8: 'August',
  9: 'September',
  10: 'October',
  11: 'November',
  12: 'December',
};

export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/**
 * Simple calendar date tuple (YYYY, M 1..12, D 1..31) that avoids timezone shift bugs.
 */
export interface CalDate {
  year: number;
  month: number;
  day: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function isValidCalDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > daysInMonth(year, month)) return false;
  return true;
}

function toUtcMs(d: CalDate): number {
  return Date.UTC(d.year, d.month - 1, d.day);
}

function fromUtcMs(ms: number): CalDate {
  const dt = new Date(ms);
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

export function addDays(d: CalDate, deltaDays: number): CalDate {
  return fromUtcMs(toUtcMs(d) + deltaDays * 86_400_000);
}

export function diffDays(a: CalDate, b: CalDate): number {
  return Math.round((toUtcMs(a) - toUtcMs(b)) / 86_400_000);
}

/**
 * Python-compatible weekday: Monday = 0 ... Sunday = 6
 */
export function weekdayMon0(d: CalDate): number {
  const jsDay = new Date(toUtcMs(d)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7;
}

export function parseIsoDateString(iso: string): CalDate {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) {
    throw new Error(`Invalid date format (expected YYYY-MM-DD): ${iso}`);
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!isValidCalDate(year, month, day)) {
    throw new Error(`Invalid calendar date: ${iso}`);
  }
  return { year, month, day };
}

export function formatIsoDate(d: CalDate): string {
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

export function nextLocalMidnight(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
}

export function todayCalDate(): CalDate {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

export function fmtDmy(day: number, month: number, year?: number | null): string {
  let s = `${Math.trunc(day)} ${MONTHS[Math.trunc(month)]}`;
  if (year !== undefined && year !== null) {
    s += ` ${Math.trunc(year)}`;
  }
  return s;
}

export function ordinal(n: number): string {
  const v = Math.trunc(n);
  const mod100 = v % 100;
  if (mod100 >= 10 && mod100 <= 20) {
    return `${v}th`;
  }
  const suffix = ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[v % 10] || 'th';
  return `${v}${suffix}`;
}

export function thanksgivingDate(year: number): CalDate {
  const d: CalDate = { year, month: 11, day: 1 };
  const offset = (3 - weekdayMon0(d) + 7) % 7;
  return { year, month: 11, day: 1 + offset + 21 };
}

export function midsummerEveSweden(year: number): CalDate {
  for (let day = 19; day <= 25; day++) {
    const d: CalDate = { year, month: 6, day };
    if (weekdayMon0(d) === 4) {
      return d;
    }
  }
  return { year, month: 6, day: 20 };
}

export function easterDate(year: number): CalDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const total = h + l - 7 * m + 114;
  const month = Math.floor(total / 31);
  const day = (total % 31) + 1;
  return { year, month, day };
}

function isFriday13th(d: CalDate): boolean {
  return d.day === 13 && weekdayMon0(d) === 4;
}

/** The first Friday the 13th on or after `from`; there is at least one every 14 months. */
export function nextFriday13th(from: CalDate): CalDate {
  let d: CalDate = from.day <= 13 ? { ...from, day: 13 } : { ...addMonths(from, 1), day: 13 };
  while (!isFriday13th(d)) d = { ...addMonths(d, 1), day: 13 };
  return d;
}

function addMonths(d: CalDate, n: number): CalDate {
  const index = d.year * 12 + (d.month - 1) + n;
  return { year: Math.floor(index / 12), month: (index % 12) + 1, day: 1 };
}

export function holidayOn(name: string, year: number): CalDate | null {
  switch (name) {
    case 'thanksgiving':
      return thanksgivingDate(year);
    case 'midsummer_eve':
      return midsummerEveSweden(year);
    case 'easter':
      return easterDate(year);
    case 'christmas':
      return { year, month: 12, day: 25 };
    case 'christmas_eve':
      return { year, month: 12, day: 24 };
    case 'new_year':
      return { year, month: 1, day: 1 };
    case 'new_year_eve':
      return { year, month: 12, day: 31 };
    case 'halloween':
      return { year, month: 10, day: 31 };
    case 'friday_13th':
      return null;
    default:
      return null;
  }
}

/** A unique key for a recurring calendar day, independent of the year. */
export function monthDay(month: number, day: number): number {
  return month * 32 + day;
}

/** Work out the distance to each nearby anniversary once for all films. */
export function nearbyDays(on: CalDate, near: number): Map<number, number> {
  const offsets = new Map<number, number>();
  const record = (key: number, delta: number) => {
    const previous = offsets.get(key);
    if (
      previous === undefined ||
      Math.abs(delta) < Math.abs(previous) ||
      (Math.abs(delta) === Math.abs(previous) && addDays(on, delta).year === on.year)
    ) {
      offsets.set(key, delta);
    }
  };
  const radius = Math.min(Math.floor(near), 366);
  for (let offset = -radius; offset <= radius; offset++) {
    const { year, month, day } = addDays(on, offset);
    record(monthDay(month, day), offset || 0);
    // In a common year, 29 February counts near 28 February, never as exact.
    if (month === 2 && day === 28 && !isLeapYear(year) && radius > 0) {
      record(monthDay(2, 29), offset || 1);
    }
  }
  return offsets;
}

export function parseMmdd(s?: string | null): [number | null, number | null] {
  if (!s || !s.includes('-')) return [null, null];
  const [mStr, dStr] = s.split('-');
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1 || d > 31) {
    return [null, null];
  }
  return [m, d];
}

export function anniversaryAge(
  thenYear: number | null | undefined,
  thenMonth: number | null | undefined,
  thenDay: number | null | undefined,
  occ: CalDate
): number | null {
  if (thenYear === null || thenYear === undefined || !thenMonth || !thenDay) {
    return null;
  }
  const y = Math.trunc(thenYear);
  const m = Math.trunc(thenMonth);
  const d = Math.trunc(thenDay);
  if (!isValidCalDate(y, m, d)) {
    return null;
  }
  const thenDate: CalDate = { year: y, month: m, day: d };
  if (toUtcMs(thenDate) > toUtcMs(occ)) {
    return null;
  }
  return occ.year - thenDate.year;
}

export function expandHolidayDates(
  item: DateEntry,
  on: CalDate,
  near = 2
): [string | null | undefined, number | null | undefined] {
  const name = item.holiday_name;
  if (!name) {
    return [item.date, item.year];
  }
  if (name === 'friday_13th') {
    for (let distance = 0; distance <= near; distance++) {
      for (const delta of distance ? [-distance, distance] : [0]) {
        const d = addDays(on, delta);
        if (isFriday13th(d)) return [`${String(d.month).padStart(2, '0')}-13`, d.year];
      }
    }
    return [null, null];
  }
  for (const y of [on.year - 1, on.year, on.year + 1]) {
    const d = holidayOn(name, y);
    if (!d) continue;
    if (Math.abs(diffDays(d, on)) <= near) {
      return [`${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`, d.year];
    }
  }
  return [null, null];
}

/** The same day in another month, clamped when that month is shorter. */
export function shiftMonth(d: CalDate, delta: number): CalDate {
  const moved = new Date(Date.UTC(d.year, d.month - 1 + delta, 1));
  const year = moved.getUTCFullYear();
  const month = moved.getUTCMonth() + 1;
  return { year, month, day: Math.min(d.day, daysInMonth(year, month)) };
}

export const FIRST_SCHEDULE_YEAR = 2026;

/** Today remains available even on a clock set before the archive begins. */
export function oldestBrowseDate(today: CalDate): CalDate {
  const start = { year: FIRST_SCHEDULE_YEAR, month: 1, day: 1 };
  const limit = shiftMonth(today, -12);
  if (diffDays(today, start) < 0) return today;
  return diffDays(limit, start) < 0 ? start : limit;
}

export function canBrowseDate(date: CalDate, today: CalDate): boolean {
  return diffDays(date, today) <= 0 && diffDays(date, oldestBrowseDate(today)) >= 0;
}
