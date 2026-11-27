import type { DateEntry, PickResult, ScoredReason, TitleRecord } from './types';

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

export const STRONG_ROUNDS = new Set([5, 10, 25, 50, 75, 100]);
export const SOFT_ROUNDS = new Set([20, 30, 40, 60, 80, 150, 200]);

export const KIND_BASE: Record<string, number> = {
  premiere: 55,
  release_pl: 50,
  release_us: 42,
  release_imdb: 40,
  birth: 0,
  death: 0,
  story: 58,
  event: 58,
  thematic: 32,
  holiday: 50,
};

export const ROLE_BIRTH: Record<string, number> = {
  director: 48,
  writer: 36,
  composer: 34,
  cast: 22,
};

export const ROLE_DEATH: Record<string, number> = {
  director: 52,
  writer: 38,
  composer: 36,
  cast: 24,
};

export const CONF_MULT: Record<string, number> = {
  high: 1.0,
  medium: 0.75,
  low: 0.5,
};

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

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function isValidCalDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > daysInMonth(year, month)) return false;
  return true;
}

export function toUtcMs(d: CalDate): number {
  return Date.UTC(d.year, d.month - 1, d.day);
}

export function fromUtcMs(ms: number): CalDate {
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
    case 'monday':
      return null;
    default:
      return null;
  }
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

export function reasonText(item: DateEntry, on: CalDate, delta: number): string {
  const [month, day] = parseMmdd(item.date);
  const year = item.year;
  const kind = item.kind;
  const person = item.person;
  const desc = item.description || '';

  const when = month && day ? fmtDmy(day, month, year) : null;
  const occ = addDays(on, delta);
  const age = month && day ? anniversaryAge(year, month, day, occ) : null;

  let near = '';
  if (delta !== 0) {
    if (delta === -1) near = ' (yesterday)';
    else if (delta === 1) near = ' (tomorrow)';
    else if (delta < 0) near = ` (${Math.abs(delta)} days ago)`;
    else near = ` (in ${delta} days)`;
  }

  if (kind === 'birth' && person && when) {
    if (age && age > 0) {
      return `${person}: ${ordinal(age)} birthday (${when})${near}`;
    }
    return `Birthday: ${person} (${when})${near}`;
  }
  if (kind === 'death' && person && when) {
    if (age && age > 0) {
      return `${person}: ${ordinal(age)} anniversary of their death (${when})${near}`;
    }
    return `Anniversary of the death of ${person} (${when})${near}`;
  }

  if (
    (kind === 'premiere' ||
      kind === 'release_pl' ||
      kind === 'release_us' ||
      kind === 'release_imdb') &&
    when
  ) {
    if (desc) {
      const label = desc.replace(/\.+$/, '');
      if (age === 0) return `${label} — today${near}`;
      if (age && age > 0) return `${label} – ${ordinal(age)} anniversary${near}`;
      return label + near;
    }
    const labelMap: Record<string, string> = {
      premiere: 'World premiere',
      release_pl: 'Polish premiere',
      release_us: 'US premiere',
      release_imdb: 'Premiere (IMDb date)',
    };
    const label = labelMap[kind] || 'Premiere';
    if (age === 0) return `${label} today, ${when}${near}`;
    if (age && age > 0) return `${label} ${when} – ${ordinal(age)} anniversary${near}`;
    return `${label} ${when}${near}`;
  }

  let extra = '';
  if (age && age > 0 && year !== null && year !== undefined) {
    extra = ` – ${ordinal(age)} anniversary`;
  }
  let text = desc ? desc : when || '';
  if (extra && !text.toLowerCase().includes('anniversary')) {
    text = text.replace(/\.+$/, '') + extra;
  }
  return text + near;
}

export function scoreItem(item: DateEntry, on: CalDate, delta: number): number {
  const kind = item.kind;
  const role = item.role || null;
  const conf = CONF_MULT[item.confidence || 'high'] ?? 1.0;
  const [month, day] = parseMmdd(item.date);
  const year = item.year;

  let base: number;
  if (kind === 'birth') {
    base = role ? (ROLE_BIRTH[role] ?? 20) : 20;
  } else if (kind === 'death') {
    base = role ? (ROLE_DEATH[role] ?? 22) : 22;
  } else {
    base = KIND_BASE[kind] ?? 20;
  }

  let bonus = 0;
  const occ = addDays(on, delta);
  const age = month && day ? anniversaryAge(year, month, day, occ) : null;
  if (month && day && year !== null && year !== undefined && age !== null) {
    const isRelease =
      kind === 'premiere' ||
      kind === 'release_pl' ||
      kind === 'release_us' ||
      kind === 'release_imdb';
    if (age === 0 && isRelease) {
      bonus += 25;
    }
    if (STRONG_ROUNDS.has(age)) {
      if (isRelease) {
        bonus += age === 25 || age === 50 || age === 75 || age === 100 ? 40 : 30;
      } else {
        bonus += 18;
      }
    } else if (SOFT_ROUNDS.has(age)) {
      bonus += 8;
    }
  }

  const score = (base + bonus) * conf;
  if (delta === 0) return score;
  const absDelta = Math.abs(delta);
  const decay = absDelta === 1 ? 0.45 : absDelta === 2 ? 0.25 : 0.1;
  return score * decay;
}

export function expandHolidayDates(
  item: DateEntry,
  on: CalDate
): [string | null | undefined, number | null | undefined] {
  const name = item.holiday_name;
  if (!name) {
    return [item.date, item.year];
  }
  if (name === 'monday') {
    if (weekdayMon0(on) === 0) {
      return [
        `${String(on.month).padStart(2, '0')}-${String(on.day).padStart(2, '0')}`,
        on.year,
      ];
    }
    return [null, null];
  }
  for (const y of [on.year - 1, on.year, on.year + 1]) {
    const d = holidayOn(name, y);
    if (!d) continue;
    if (Math.abs(diffDays(d, on)) <= 2) {
      return [
        `${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`,
        d.year,
      ];
    }
  }
  return [null, null];
}

export function totalScore(reasons: ScoredReason[]): number {
  const bestByDay = new Map<string, number>();
  for (const r of reasons) {
    const key = `${r.date ?? ''}|${r.delta}`;
    const sc = r.score;
    const prev = bestByDay.get(key);
    if (prev === undefined || sc > prev) {
      bestByDay.set(key, sc);
    }
  }
  const scores = Array.from(bestByDay.values()).sort((a, b) => b - a);
  if (scores.length === 0) return 0.0;
  const restSum = scores.slice(1).reduce((acc, v) => acc + v, 0);
  return scores[0] + 0.3 * restSum;
}

function candidateForYear(year: number, month: number, day: number): CalDate | null {
  if (isValidCalDate(year, month, day)) {
    return { year, month, day };
  }
  // Leap-day (02-29) in non-leap years maps to 02-28 so nearby checks around Feb 28 / Mar 1 work
  if (month === 2 && day === 29) {
    return { year, month: 2, day: 28 };
  }
  return null;
}

export function collect(titles: TitleRecord[], on: CalDate, near = 2): PickResult[] {
  const results: PickResult[] = [];
  for (const t of titles) {
    const reasons: ScoredReason[] = [];
    for (const rawItem of t.dates || []) {
      let item = rawItem;
      if (item.holiday_name) {
        const [mm, yr] = expandHolidayDates(item, on);
        if (!mm) continue;
        item = { ...item, date: mm };
        if (yr !== null && yr !== undefined) {
          item.year = yr;
        }
      }
      const [month, day] = parseMmdd(item.date);
      if (!month || !day) continue;

      const isLeapDateOnNonLeapYear =
        month === 2 && day === 29 && !isLeapYear(on.year);

      const candidates: CalDate[] = [];
      for (const y of [on.year, on.year - 1, on.year + 1]) {
        const c = candidateForYear(y, month, day);
        if (c) candidates.push(c);
      }
      if (candidates.length === 0) continue;

      let bestDelta: number | null = null;
      for (const c of candidates) {
        let delta = diffDays(c, on);
        // In a non-leap year, Feb 29 has no exact occurrence on Feb 28 (treat as -1 day / nearby)
        if (isLeapDateOnNonLeapYear && c.year === on.year && delta === 0) {
          delta = 1;
        }
        if (Math.abs(delta) <= near) {
          if (bestDelta === null || Math.abs(delta) < Math.abs(bestDelta)) {
            bestDelta = delta;
          }
        }
      }
      if (bestDelta === null) continue;

      const sc = scoreItem(item, on, bestDelta);
      const text = reasonText(item, on, bestDelta);
      const occ = addDays(on, bestDelta);
      const age = anniversaryAge(item.year, month, day, occ);
      reasons.push({
        score: sc,
        delta: bestDelta,
        kind: item.kind,
        role: item.role ?? null,
        person: item.person ?? null,
        confidence: item.confidence || 'high',
        text,
        date: item.date,
        year: item.year,
        age,
        isStrongRound: age !== null && STRONG_ROUNDS.has(age),
      });
    }
    if (reasons.length === 0) continue;
    reasons.sort((a, b) => b.score - a.score);
    const total = totalScore(reasons);
    const hasExact = reasons.some((r) => r.delta === 0);
    results.push({
      title: t.title,
      title_pl: t.title_pl || t.title,
      year: t.year,
      id: t.id,
      type: t.type,
      imdb_rating: t.imdb_rating,
      genres: t.genres || [],
      directors: t.directors || [],
      writers: t.writers || [],
      composers: t.composers || [],
      cast: t.cast || [],
      score: total,
      reasons,
      has_exact: hasExact,
    });
  }

  results.sort((a, b) => {
    if (a.has_exact !== b.has_exact) {
      return a.has_exact ? -1 : 1;
    }
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return (b.imdb_rating || 0) - (a.imdb_rating || 0);
  });
  return results;
}

export function typeLabel(t?: string | null): string {
  if (!t) return 'movie';
  const map: Record<string, string> = {
    movie: 'movie',
    tvSeries: 'series',
    tvMiniSeries: 'miniseries',
    tvSpecial: 'special',
  };
  return map[t] || t;
}

export interface DaySummary {
  date: CalDate;
  iso: string;
  topPick: PickResult | null;
  exactCount: number;
  nearCount: number;
  hasStrongRound: boolean;
}

export function collectMonthSummaries(
  titles: TitleRecord[],
  year: number,
  month: number
): DaySummary[] {
  const numDays = daysInMonth(year, month);
  const out: DaySummary[] = [];
  for (let day = 1; day <= numDays; day++) {
    const d: CalDate = { year, month, day };
    const picks = collect(titles, d, 2);
    const exact = picks.filter((p) => p.has_exact);
    const near = picks.filter((p) => !p.has_exact);
    const topPick = picks[0] || null;
    const hasStrongRound = exact.some((p) =>
      p.reasons.some((r) => r.delta === 0 && r.isStrongRound)
    );
    out.push({
      date: d,
      iso: formatIsoDate(d),
      topPick,
      exactCount: exact.length,
      nearCount: near.length,
      hasStrongRound,
    });
  }
  return out;
}

export interface RoundAnniversaryHighlight {
  date: CalDate;
  iso: string;
  title: string;
  id: string;
  filmYear?: number | null;
  age: number;
  kind: string;
  reasonText: string;
  score: number;
}

export function findRoundAnniversariesInYear(
  titles: TitleRecord[],
  year: number
): RoundAnniversaryHighlight[] {
  const highlights: RoundAnniversaryHighlight[] = [];
  for (const t of titles) {
    for (const item of t.dates || []) {
      const [m, d] = parseMmdd(item.date);
      if (!m || !d || !item.year) continue;
      if (!isValidCalDate(year, m, d)) continue;
      const cal: CalDate = { year, month: m, day: d };
      const age = anniversaryAge(item.year, m, d, cal);
      if (age !== null && STRONG_ROUNDS.has(age)) {
        highlights.push({
          date: cal,
          iso: formatIsoDate(cal),
          title: t.title,
          id: t.id,
          filmYear: t.year,
          age,
          kind: item.kind,
          reasonText: reasonText(item, cal, 0),
          score: scoreItem(item, cal, 0),
        });
      }
    }
  }
  highlights.sort((a, b) => {
    const diff = toUtcMs(a.date) - toUtcMs(b.date);
    if (diff !== 0) return diff;
    return b.score - a.score;
  });
  return highlights;
}

function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function generateIcsCalendar(
  titles: TitleRecord[],
  year: number,
  month?: number | null,
  listName = 'watchlist'
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Film for the Day//FFTD//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:Film for the Day (${listName})`,
  ];

  const months = month ? [month] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  for (const m of months) {
    const summaries = collectMonthSummaries(titles, year, m);
    for (const daySummary of summaries) {
      const top = daySummary.topPick;
      if (!top || !top.has_exact) continue;
      const startStr = `${daySummary.date.year}${String(daySummary.date.month).padStart(2, '0')}${String(daySummary.date.day).padStart(2, '0')}`;
      const nextDay = addDays(daySummary.date, 1);
      const endStr = `${nextDay.year}${String(nextDay.month).padStart(2, '0')}${String(nextDay.day).padStart(2, '0')}`;
      const exactReasons = top.reasons
        .filter((r) => r.delta === 0)
        .slice(0, 4)
        .map((r) => `• ${r.text}`)
        .join('\n');
      const yearSuffix = top.year ? ` (${top.year})` : '';
      const summary = `🎬 ${top.title}${yearSuffix}`;
      const desc = `${exactReasons}\nIMDb: https://www.imdb.com/title/${top.id}/`;

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:fftd-${listName}-${startStr}-${top.id}@film-for-the-day`);
      lines.push(`DTSTAMP:${stamp}`);
      lines.push(`DTSTART;VALUE=DATE:${startStr}`);
      lines.push(`DTEND;VALUE=DATE:${endStr}`);
      lines.push(`SUMMARY:${escapeIcsText(summary)}`);
      lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
      lines.push(`URL:https://www.imdb.com/title/${top.id}/`);
      lines.push('END:VEVENT');
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
