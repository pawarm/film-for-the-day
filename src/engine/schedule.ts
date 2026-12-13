import {
  addDays,
  diffDays,
  expandHolidayDates,
  FIRST_SCHEDULE_YEAR,
  formatIsoDate,
  isLeapYear,
  monthDay,
  nearbyDays,
  parseMmdd,
  shiftMonth,
  type CalDate,
} from './calendar';
import { isKeptDate } from './judgment';
import { collect, compareQuality } from './pick';
import { dateVisibleInRegion, type HomeRegion } from './region';
import { hasDayOccasion } from './scoring';
import type { PickResult, TitleRecord } from './types';

export const NEARBY_DAYS = 3;
const FILM_COOLDOWN_DAYS = 365;
export const LAST_YEAR_WINDOW_DAYS = 7;
export const DIRECTOR_WINDOW_DAYS = 7;

interface ScheduledPick extends PickResult {
  kind: NonNullable<PickResult['kind']>;
}

interface ScheduleDay {
  pick: ScheduledPick | null;
  candidates: ScheduledPick[];
}

type Schedule = ReadonlyMap<string, ScheduleDay>;

/**
 * A year's films in day order from 1 January, as IMDb IDs ('' for a day
 * without a film). The next year needs only this from it.
 */
export type YearPicks = readonly string[];

/** Years whose picks were worked out ahead, such as the collection's at build time. */
export type PicksByYear = Readonly<Partial<Record<number, YearPicks>>>;

function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

/** The films a year's schedule picked, in day order. */
export function yearPicks(schedule: Schedule, year: number): string[] {
  const start = { year, month: 1, day: 1 };
  return Array.from(
    { length: daysInYear(year) },
    (_, index) => schedule.get(formatIsoDate(addDays(start, index)))?.pick?.film.id ?? ''
  );
}

/** Find titles worth scoring without rescanning the entire collection for every day. */
function candidateIndex(films: TitleRecord[], region: HomeRegion) {
  const fixed = new Map<number, TitleRecord[]>();
  const holidays = new Map<string, TitleRecord[]>();
  for (const film of films) {
    for (const entry of film.dates ?? []) {
      if (!isKeptDate(entry, film) || !dateVisibleInRegion(entry, region)) continue;
      if (entry.holiday_name) {
        const name = entry.holiday_name;
        if (!holidays.has(name)) holidays.set(name, []);
        holidays.get(name)?.push(film);
      } else {
        const [month, day] = parseMmdd(entry.date);
        if (!month || !day) continue;
        const key = monthDay(month, day);
        if (!fixed.has(key)) fixed.set(key, []);
        fixed.get(key)?.push(film);
      }
    }
  }
  return (date: CalDate) => {
    const candidates = new Set<TitleRecord>();
    for (const key of nearbyDays(date, NEARBY_DAYS).keys()) {
      for (const film of fixed.get(key) ?? []) candidates.add(film);
    }
    for (const [holiday_name, titles] of holidays) {
      if (expandHolidayDates({ kind: 'holiday', holiday_name }, date, NEARBY_DAYS)[0]) {
        for (const film of titles) candidates.add(film);
      }
    }
    return [...candidates];
  };
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : Number(a > b);
}

function compareReasons(a: ScheduledPick, b: ScheduledPick): number {
  return (
    Number(a.kind !== 'exact') - Number(b.kind !== 'exact') ||
    Number(hasDayOccasion(b.reasons)) - Number(hasDayOccasion(a.reasons)) ||
    b.score - a.score
  );
}

function byQuality(a: ScheduledPick, b: ScheduledPick): number {
  return compareQuality(a.film, b.film) || compareIds(a.film.id, b.film.id);
}

function decade(film: TitleRecord): number {
  return Math.floor((film.year ?? 0) / 10);
}

function directors(film: TitleRecord): string[] {
  return (film.directors ?? [])
    .map((name) => name.trim().replace(/\s+/g, ' ').toLowerCase())
    .filter(Boolean);
}

export function wildcard(film: TitleRecord): ScheduledPick {
  return { film, kind: 'wildcard', reasons: [], score: 0, has_exact: false };
}

function datedCandidates(films: TitleRecord[], date: CalDate, region: HomeRegion) {
  return collect(films, date, NEARBY_DAYS, region)
    .map<ScheduledPick>((pick) => ({ ...pick, kind: pick.has_exact ? 'exact' : 'nearby' }))
    .sort((a, b) => compareReasons(a, b) || byQuality(a, b));
}

/** Hardest dates first, with nearby dates and wildcards available when exact picks run out. */
export function buildSchedule(
  films: TitleRecord[],
  year: number,
  region: HomeRegion,
  previousYear?: YearPicks
): Schedule {
  const schedule = new Map<string, ScheduleDay>();
  if (!films.length) return schedule;

  const candidatesOn = candidateIndex(films, region);
  const wildcards = films.map(wildcard).sort(byQuality);
  const days: Array<{
    date: CalDate;
    index: number;
    candidates: ScheduledPick[];
    exactCount: number;
  }> = [];
  const dayCount = daysInYear(year);
  const start = { year, month: 1, day: 1 };
  for (let index = 0; index < dayCount; index++) {
    const date = addDays(start, index);
    const candidates = datedCandidates(candidatesOn(date), date, region);
    const exactCount = candidates.filter(({ has_exact }) => has_exact).length;
    days.push({ date, index, candidates, exactCount });
  }
  // Every film with an occasion on a day (a holiday, story or event date) waits
  // for it, not only the day's first choice: a holiday has several films, and
  // last year's showing can rule out the first.
  const occasionDates = new Map<string, number[]>();
  for (const { index, candidates } of days) {
    for (const { film, reasons } of candidates) {
      if (!hasDayOccasion(reasons)) continue;
      occasionDates.set(film.id, [...(occasionDates.get(film.id) ?? []), index]);
    }
  }
  days.sort(
    (a, b) =>
      (a.exactCount || films.length + 1) - (b.exactCount || films.length + 1) ||
      (a.candidates.length || films.length + 1) - (b.candidates.length || films.length + 1) ||
      a.index - b.index
  );

  const directorKeys = new Map(films.map((film) => [film.id, directors(film)]));
  const showings = new Map<string, number[]>();
  const decades = new Map<number, number>();
  const byDecade = (a: ScheduledPick, b: ScheduledPick) =>
    (decades.get(decade(a.film)) ?? 0) - (decades.get(decade(b.film)) ?? 0);
  const chosen: Array<ScheduledPick | null> = Array.from({ length: dayCount }, () => null);
  const lastYearStart = { year: year - 1, month: 1, day: 1 };
  const previous = (date: CalDate) => previousYear?.[diffDays(date, lastYearStart)] || null;
  const previousTail = Array.from({ length: DIRECTOR_WINDOW_DAYS }, (_, index) =>
    previous(addDays(start, index - DIRECTOR_WINDOW_DAYS))
  );

  const assign = ({ date, index, candidates }: (typeof days)[number], exactOnly: boolean) => {
    const blockedFilms = new Set<string>();
    if (previousYear) {
      const lastYear = shiftMonth(date, -12);
      for (let offset = -LAST_YEAR_WINDOW_DAYS; offset <= LAST_YEAR_WINDOW_DAYS; offset++) {
        const previousDate = addDays(lastYear, offset);
        const pick = previousDate.year === year - 1 ? previous(previousDate) : null;
        if (pick) blockedFilms.add(pick);
      }
    }

    const blockedDirectors = new Set<string>();
    for (
      let offset = index - DIRECTOR_WINDOW_DAYS;
      offset <= index + DIRECTOR_WINDOW_DAYS;
      offset++
    ) {
      const neighbor =
        offset < 0 ? previousTail[offset + DIRECTOR_WINDOW_DAYS] : chosen[offset]?.film.id;
      for (const name of (neighbor && directorKeys.get(neighbor)) || []) {
        blockedDirectors.add(name);
      }
    }
    const allowed = ({ film }: ScheduledPick) =>
      !blockedFilms.has(film.id) &&
      !directorKeys.get(film.id)?.some((name) => blockedDirectors.has(name));
    const gap = ({ film }: ScheduledPick) => {
      const dates = showings.get(film.id);
      return dates ? Math.min(...dates.map((day) => Math.abs(index - day))) : Infinity;
    };
    const fresh = (pick: ScheduledPick) => gap(pick) > FILM_COOLDOWN_DAYS;
    const eligible = candidates.filter(allowed);
    const reservedForOccasion = (pick: ScheduledPick) =>
      !hasDayOccasion(pick.reasons) &&
      occasionDates.get(pick.film.id)?.some((day) => day !== index);
    const rank = (a: ScheduledPick, b: ScheduledPick) =>
      Number(a.kind !== 'exact') - Number(b.kind !== 'exact') ||
      Number(Boolean(reservedForOccasion(a))) - Number(Boolean(reservedForOccasion(b))) ||
      compareReasons(a, b) ||
      byDecade(a, b) ||
      byQuality(a, b);
    const longestGap = (a: ScheduledPick, b: ScheduledPick) => gap(b) - gap(a) || rank(a, b);
    let pick = eligible
      .filter((entry) => fresh(entry) && (!exactOnly || entry.has_exact))
      .sort(rank)[0];
    let alternatives = candidates;
    if (!pick && !exactOnly) {
      const datedIds = new Set(candidates.map(({ film }) => film.id));
      const eligibleWildcards = wildcards.filter(
        (entry) => !datedIds.has(entry.film.id) && allowed(entry)
      );
      pick =
        eligibleWildcards.filter(fresh).sort(rank)[0] ??
        eligible.sort(longestGap)[0] ??
        eligibleWildcards.sort(longestGap)[0];
      if (pick?.kind === 'wildcard') {
        alternatives = [...eligible, ...eligibleWildcards.sort(longestGap)];
      }
    }

    schedule.set(formatIsoDate(date), { pick: pick ?? null, candidates: alternatives });
    chosen[index] = pick ?? null;
    if (pick) {
      const dates = showings.get(pick.film.id) ?? [];
      dates.push(index);
      showings.set(pick.film.id, dates);
      const bucket = decade(pick.film);
      decades.set(bucket, (decades.get(bucket) ?? 0) + 1);
    }
  };

  // Give exact dates first use of the films. A fallback must not take another day's exact pick.
  for (const day of days) assign(day, true);
  for (const day of days) if (!chosen[day.index]) assign(day, false);
  return schedule;
}

/**
 * Cache years per list and home setting. The chain always starts in 2026, and
 * each year keeps clear of the films picked around the same dates the year
 * before. `known` holds picks worked out ahead: a year is built from the latest
 * year before it with known picks, rather than from 2026. `remember` hears the
 * picks of each year from 2026 that is built here. Use .day for a card and
 * .hasMatch for calendar dots to avoid building an entire saved year.
 */
export function createSchedule(
  films: TitleRecord[],
  region: HomeRegion,
  known: PicksByYear = {},
  remember?: (year: number, picks: YearPicks) => void
) {
  const years = new Map<number, Schedule>();
  const filmIds = new Set(films.map(({ id }) => id));
  // Validate a saved year once, even when the calendar asks about every day in it.
  const savedYears = new Map<number, YearPicks>();
  for (const [key, picks] of Object.entries(known)) {
    const year = Number(key);
    if (
      Array.isArray(picks) &&
      picks.length === daysInYear(year) &&
      picks.every((id) => id === '' || filmIds.has(id))
    ) {
      savedYears.set(year, picks);
    }
  }
  const getYear = (year: number): Schedule => {
    const cached = years.get(year);
    if (cached) return cached;
    let from = year;
    let previous: YearPicks | undefined;
    while (from > FIRST_SCHEDULE_YEAR) {
      const built = years.get(from - 1);
      previous = built ? yearPicks(built, from - 1) : savedYears.get(from - 1);
      if (previous) break;
      from--;
    }
    for (; ; from++) {
      let schedule = years.get(from);
      if (!schedule) {
        schedule = buildSchedule(films, from, region, previous);
        years.set(from, schedule);
        if (remember && from >= FIRST_SCHEDULE_YEAR) remember(from, yearPicks(schedule, from));
      }
      if (from === year) return schedule;
      previous = yearPicks(schedule, from);
    }
  };

  const savedId = (date: CalDate) =>
    savedYears.get(date.year)?.[diffDays(date, { year: date.year, month: 1, day: 1 })];
  const days = new Map<string, ScheduleDay>();
  let candidatesOn: ReturnType<typeof candidateIndex> | undefined;
  const day = (date: CalDate) => {
    const key = formatIsoDate(date);
    const built = years.get(date.year);
    if (built) return built.get(key);
    const cached = days.get(key);
    if (cached) return cached;

    // Exact and nearby leads keep all the day's dated alternatives in their
    // original order. Wildcard alternatives depend on the year's assignments.
    const id = savedId(date);
    if (id) {
      candidatesOn ??= candidateIndex(films, region);
      const candidates = datedCandidates(candidatesOn(date), date, region);
      const pick = candidates.find(({ film }) => film.id === id);
      if (pick) {
        const result = { pick, candidates };
        days.set(key, result);
        return result;
      }
    }
    return getYear(date.year).get(key);
  };

  // Calendar dots only need to know whether a film is available.
  const hasMatch = (date: CalDate, excluded: Readonly<Record<string, string>>) => {
    const id = years.has(date.year) ? undefined : savedId(date);
    if (id === '') return false;
    if (id && !Object.hasOwn(excluded, id)) return true;
    const match = day(date);
    if (!match?.pick) return false;
    return (
      !Object.hasOwn(excluded, match.pick.film.id) ||
      match.candidates.some(({ film }) => !Object.hasOwn(excluded, film.id))
    );
  };
  return Object.assign(getYear, { day, hasMatch });
}

/** Keep the schedule fixed when a user marks a film as seen. */
export function schedulePicks(
  day: ScheduleDay | undefined,
  seen: Readonly<Record<string, string>> = {}
): ScheduledPick[] {
  if (!day?.pick) return [];
  const ordered = [day.pick, ...day.candidates.filter(({ film }) => film.id !== day.pick?.film.id)];
  return ordered.filter(({ film }) => !Object.hasOwn(seen, film.id));
}
