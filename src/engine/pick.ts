/**
 * Picking films for a day: which titles match a date, in what order, and the
 * next day with a match. Dates, scoring and wording live in their own modules.
 */
import {
  addDays,
  anniversaryAge,
  diffDays,
  expandHolidayDates,
  isLeapYear,
  isValidCalDate,
  parseMmdd,
  type CalDate,
} from './calendar';
import { hasPrimaryReason, isKeptDate } from './judgment';
import { dateVisibleInRegion, DEFAULT_HOME_REGION, type HomeRegion } from './region';
import { hasDayOccasion, scoreItem, STRONG_ROUNDS, totalScore } from './scoring';
import type { PickResult, ScoredReason, TitleRecord } from './types';
import { reasonText } from './wording';

/** A film also counts for a day when one of its dates is this many days before or after. */
const NEAR_DAYS = 1;

/**
 * Which of two films with equal reasons goes first: the collection's curated
 * order, which every collection film has, then IMDb rating, which a personal
 * list usually has from its CSV. Wikidata records a rating for only some
 * collection films, so the order comes first.
 */
export function compareQuality(a: TitleRecord, b: TitleRecord): number {
  const rank = (film: TitleRecord) => film.collection_rank ?? Number.MAX_SAFE_INTEGER;
  return rank(a) - rank(b) || (b.imdb_rating ?? 0) - (a.imdb_rating ?? 0);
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
      if (!dateVisibleInRegion(rawItem, region)) continue;
      if (!isKeptDate(rawItem, t)) continue;
      let item = rawItem;
      if (item.holiday_name) {
        const [mm, yr] = expandHolidayDates(item, on, near);
        if (!mm) continue;
        item = { ...item, date: mm };
        if (yr !== null && yr !== undefined) {
          item.year = yr;
        }
      }
      const [month, day] = parseMmdd(item.date);
      if (!month || !day) continue;

      const isLeapDateOnNonLeapYear = month === 2 && day === 29 && !isLeapYear(on.year);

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
        ...(item.match ? { match: item.match } : {}),
        ...(item.character ? { character: item.character } : {}),
        ...(item.source ? { source: item.source } : {}),
      });
    }
    if (reasons.length === 0) continue;
    reasons.sort((a, b) => b.score - a.score);
    const total = totalScore(reasons);
    const hasExact = reasons.some((r) => r.delta === 0);
    results.push({ film: t, score: total, reasons, has_exact: hasExact });
  }

  results.sort((a, b) => {
    if (a.has_exact !== b.has_exact) {
      return a.has_exact ? -1 : 1;
    }
    // A story, holiday or themed day outranks a round premiere or a birthday.
    const aOccasion = hasDayOccasion(a.reasons);
    const bOccasion = hasDayOccasion(b.reasons);
    if (aOccasion !== bOccasion) {
      return aOccasion ? -1 : 1;
    }
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return compareQuality(a.film, b.film);
  });
  return results;
}

export interface NextMatch {
  date: CalDate;
  daysAhead: number;
  pick: PickResult;
}

/**
 * The first day after `from` with a primary reason, and that day's top pick.
 */
export function findNextMatch(
  titles: TitleRecord[],
  from: CalDate,
  maxDays = 366,
  region: HomeRegion = DEFAULT_HOME_REGION
): NextMatch | null {
  for (let daysAhead = 1; daysAhead <= maxDays; daysAhead++) {
    const date = addDays(from, daysAhead);
    const pick = collect(titles, date, 0, region).find(hasPrimaryReason);
    if (pick) {
      return { date, daysAhead, pick };
    }
  }
  return null;
}

/**
 * A fast test for "does this day have a film of its own?", for marking many days at once.
 * Agrees with `collect(titles, day, 0).some(hasPrimaryReason)`.
 */
export function exactMatchIndex(
  titles: TitleRecord[],
  region: HomeRegion = DEFAULT_HOME_REGION
): (on: CalDate) => boolean {
  const fixedDays = new Set<string>();
  const movableHolidays = new Set<string>();
  for (const t of titles) {
    for (const item of t.dates || []) {
      if (!dateVisibleInRegion(item, region)) continue;
      if (!isKeptDate(item, t)) continue;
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
