/**
 * Picking films for a day: which titles match a date, in what order, and the
 * next day with a match. The calendar, scoring and wording helpers live in their
 * own modules and are re-exported here.
 */
import {
  addDays,
  anniversaryAge,
  daysInMonth,
  diffDays,
  expandHolidayDates,
  formatIsoDate,
  isLeapYear,
  isValidCalDate,
  parseMmdd,
  toUtcMs,
  type CalDate,
} from './calendar';
import { dateVisibleInRegion, DEFAULT_HOME_REGION, type HomeRegion } from './region';
import { scoreItem, STRONG_ROUNDS, totalScore } from './scoring';
import type { PickResult, ScoredReason, TitleRecord } from './types';
import { reasonText } from './wording';

export * from './calendar';
export * from './scoring';
export * from './wording';

/** A film also counts for a day when one of its dates is this many days before or after. */
const NEAR_DAYS = 1;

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
        release_stage: item.release_stage ?? null,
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
