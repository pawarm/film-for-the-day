import {
  countryFromRelease,
  dateVisibleInRegion,
  DEFAULT_HOME_REGION,
  isNationalReleaseKind,
  isReleaseKind,
  nationalReleaseWeight,
  type HomeRegion,
} from './region';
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

/** A film also counts for a day when one of its dates is this many days before or after. */
const NEAR_DAYS = 1;

export const STRONG_ROUNDS = new Set([5, 10, 25, 50, 75, 100]);
export const SOFT_ROUNDS = new Set([20, 30, 40, 60, 80, 150, 200]);

export const KIND_BASE: Record<string, number> = {
  premiere: 55,
  release_pl: 50,
  release_us: 42,
  release_gb: 50,
  release_imdb: 40,
  birth: 0,
  death: 0,
  story: 58,
  event: 58,
  // A day the film belongs to (Christmas for a Christmas classic, Pi Day for Pi):
  // above an ordinary premiere anniversary (55), below a story date (58) or a
  // holiday the film is set on (60). Weaker ties carry medium confidence (42).
  thematic: 56,
  // A film set on a holiday is the strongest reason to watch it that day: on the
  // day itself it should beat any anniversary that isn't a round number (premiere
  // 55, story 58), and still lose to round ones (a 25th premiere scores 95).
  holiday: 60,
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

  if (isReleaseKind(kind) && when) {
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
      release_gb: 'UK premiere',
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

export function scoreItem(
  item: DateEntry,
  on: CalDate,
  delta: number,
  region: HomeRegion = DEFAULT_HOME_REGION
): number {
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
  } else if (isNationalReleaseKind(kind)) {
    base = nationalReleaseWeight(countryFromRelease(item), region);
  } else {
    base = KIND_BASE[kind] ?? 20;
  }

  let bonus = 0;
  const occ = addDays(on, delta);
  const age = month && day ? anniversaryAge(year, month, day, occ) : null;
  if (month && day && year !== null && year !== undefined && age !== null) {
    const isRelease = isReleaseKind(kind);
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

/** The strongest reason in each group, highest score first. */
function strongestBy(
  reasons: ScoredReason[],
  keyOf: (r: ScoredReason) => string
): ScoredReason[] {
  const best = new Map<string, ScoredReason>();
  for (const r of reasons) {
    const key = keyOf(r);
    const prev = best.get(key);
    if (prev === undefined || r.score > prev.score) {
      best.set(key, r);
    }
  }
  return Array.from(best.values()).sort((a, b) => b.score - a.score);
}

function dayKey(r: ScoredReason): string {
  return `${r.date ?? ''}|${r.delta}`;
}

/** For scoring, everything on one calendar day counts once, by its strongest reason. */
export function totalScore(reasons: ScoredReason[]): number {
  const scores = strongestBy(reasons, dayKey).map((r) => r.score);
  if (scores.length === 0) return 0.0;
  const restSum = scores.slice(1).reduce((acc, v) => acc + v, 0);
  return scores[0] + 0.3 * restSum;
}

/**
 * Groups reasons that state the same fact: the premieres of one day (world, US,
 * Polish), or the story and holiday entries of one day. Each person's birth or
 * death is a fact of its own.
 */
function factKey(r: ScoredReason): string {
  if (RELEASE_VERBS[r.kind] !== undefined) return `${dayKey(r)}|release`;
  if (r.kind === 'birth' || r.kind === 'death') {
    return `${dayKey(r)}|${r.kind}|${r.person ?? ''}`;
  }
  return `${dayKey(r)}|occasion`;
}

/**
 * Reasons to show for a pick: each distinct fact once, the selected day first.
 */
export function displayReasons(reasons: ScoredReason[]): ScoredReason[] {
  return strongestBy(reasons, factKey).sort((a, b) => {
    const aNear = a.delta === 0 ? 0 : 1;
    const bNear = b.delta === 0 ? 0 : 1;
    return aNear - bNear || b.score - a.score;
  });
}

const ROLE_CLAUSE: Record<string, string> = {
  director: 'who directed it',
  writer: 'who wrote it',
  composer: 'who scored it',
  cast: 'who appears in it',
};

/** Past and present forms; the film title is the implied subject. */
const RELEASE_VERBS: Record<string, [string, string]> = {
  premiere: ['premiered', 'premieres'],
  release_pl: ['premiered in Poland', 'premieres in Poland'],
  release_us: ['premiered in the US', 'premieres in the US'],
  release_gb: ['premiered in the UK', 'premieres in the UK'],
  release_imdb: ['was released', 'is released'],
};

const WIKIDATA_SUBJECT_RE = /^Wikidata subject \/ event:\s*(.+?)\s*\([^()]*\)\.?$/;

/**
 * Where a reason's day sits relative to the day on screen. "today" and "yesterday"
 * are only true when that day really is today; other days get neutral wording.
 */
function dayWord(delta: number, isToday: boolean): string {
  if (isToday) {
    if (delta === 0) return 'today';
    if (delta === -1) return 'yesterday';
    if (delta === 1) return 'tomorrow';
    if (delta === -2) return 'the day before yesterday';
    if (delta === 2) return 'the day after tomorrow';
    return delta < 0 ? `${-delta} days ago` : `in ${delta} days`;
  }
  if (delta === 0) return 'on this day';
  if (delta === -1) return 'the day before';
  if (delta === 1) return 'the day after';
  const count = Math.abs(delta) === 2 ? 'two' : String(Math.abs(delta));
  return `${count} days ${delta < 0 ? 'before' : 'after'}`;
}

function agoPhrase(age: number, delta: number, isToday: boolean): string {
  const when = dayWord(delta, isToday);
  if (age === 0) return when;
  return `${age === 1 ? 'a year' : `${age} years`} ago ${when}`;
}

function withPeriod(s: string): string {
  const t = s.trim();
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

/**
 * The reason as one plain sentence, e.g. "premiered 84 years ago yesterday."
 * Premiere sentences start lowercase because they continue from the film title.
 * Pass `isToday: false` when the day on screen is not today.
 */
export function reasonSentence(
  r: ScoredReason,
  { isToday = true }: { isToday?: boolean } = {}
): string {
  const age = r.age ?? null;
  const isPerson = r.kind === 'birth' || r.kind === 'death';

  if (isPerson && r.person && age !== null) {
    const clause = r.role ? ROLE_CLAUSE[r.role] : undefined;
    const who = clause ? `${r.person}, ${clause},` : r.person;
    const verb = r.kind === 'birth' ? 'was born' : 'died';
    return `${who} ${verb} ${agoPhrase(age, r.delta, isToday)}.`;
  }

  const verbs = RELEASE_VERBS[r.kind];
  if (verbs && age !== null) {
    if (age === 0) {
      return `${r.delta < 0 ? verbs[0] : verbs[1]} ${dayWord(r.delta, isToday)}.`;
    }
    return `${verbs[0]} ${agoPhrase(age, r.delta, isToday)}.`;
  }

  const desc = (r.description || '').trim();
  if (desc && !verbs && !isPerson) {
    const subject = WIKIDATA_SUBJECT_RE.exec(desc);
    const base = withPeriod(subject ? subject[1] : desc);
    let tail = '';
    if (age !== null && age > 0) tail = agoPhrase(age, r.delta, isToday);
    else if (r.delta !== 0) tail = dayWord(r.delta, isToday);
    return tail ? `${base} ${tail[0].toUpperCase()}${tail.slice(1)}.` : base;
  }

  return withPeriod(r.text);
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

export function collect(
  titles: TitleRecord[],
  on: CalDate,
  near = NEAR_DAYS,
  region: HomeRegion = DEFAULT_HOME_REGION
): PickResult[] {
  const results: PickResult[] = [];
  for (const t of titles) {
    const reasons: ScoredReason[] = [];
    for (const rawItem of t.dates || []) {
      if (rawItem.hidden || !dateVisibleInRegion(rawItem, region)) continue;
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

      const sc = scoreItem(item, on, bestDelta, region);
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
        description: item.description ?? null,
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

export interface NextMatch {
  date: CalDate;
  daysAhead: number;
  pick: PickResult;
}

/**
 * The first day after `from` with an exact match, and that day's top pick.
 */
export function findNextMatch(
  titles: TitleRecord[],
  from: CalDate,
  maxDays = 366,
  region: HomeRegion = DEFAULT_HOME_REGION
): NextMatch | null {
  for (let daysAhead = 1; daysAhead <= maxDays; daysAhead++) {
    const date = addDays(from, daysAhead);
    const picks = collect(titles, date, 0, region);
    if (picks.length > 0) {
      return { date, daysAhead, pick: picks[0] };
    }
  }
  return null;
}

/**
 * A fast test for "does this day have an exact match?", for marking many days at once.
 * Agrees with `collect(titles, day, 0).length > 0`.
 */
export function exactMatchIndex(
  titles: TitleRecord[],
  region: HomeRegion = DEFAULT_HOME_REGION
): (on: CalDate) => boolean {
  const fixedDays = new Set<string>();
  const movableHolidays = new Set<string>();
  for (const t of titles) {
    for (const item of t.dates || []) {
      if (item.hidden || !dateVisibleInRegion(item, region)) continue;
      if (item.holiday_name) {
        movableHolidays.add(item.holiday_name);
        continue;
      }
      const [month, day] = parseMmdd(item.date);
      if (month && day) fixedDays.add(`${month}-${day}`);
    }
  }
  const holidayNames = Array.from(movableHolidays);

  return (on: CalDate) => {
    if (fixedDays.has(`${on.month}-${on.day}`)) return true;
    return holidayNames.some((name) => {
      const [mmdd] = expandHolidayDates({ kind: 'holiday', holiday_name: name }, on);
      const [month, day] = parseMmdd(mmdd);
      return month === on.month && day === on.day;
    });
  };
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

interface DaySummary {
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
  month: number,
  region: HomeRegion = DEFAULT_HOME_REGION
): DaySummary[] {
  const numDays = daysInMonth(year, month);
  const out: DaySummary[] = [];
  for (let day = 1; day <= numDays; day++) {
    const d: CalDate = { year, month, day };
    const picks = collect(titles, d, NEAR_DAYS, region);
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

interface RoundAnniversaryHighlight {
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
  year: number,
  region: HomeRegion = DEFAULT_HOME_REGION
): RoundAnniversaryHighlight[] {
  const highlights: RoundAnniversaryHighlight[] = [];
  for (const t of titles) {
    for (const item of t.dates || []) {
      if (item.hidden || !dateVisibleInRegion(item, region)) continue;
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
          score: scoreItem(item, cal, 0, region),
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
  listName = 'watchlist',
  region: HomeRegion = DEFAULT_HOME_REGION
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
    const summaries = collectMonthSummaries(titles, year, m, region);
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
