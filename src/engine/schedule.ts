import {
  addDays,
  expandHolidayDates,
  FIRST_SCHEDULE_YEAR,
  formatIsoDate,
  isLeapYear,
  parseMmdd,
  shiftMonth,
  type CalDate,
} from './calendar';
import { isKeptDate } from './judgment';
import { collect } from './pick';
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

function monthDay(month: number, day: number): number {
  return month * 32 + day;
}

/** Find titles worth scoring without rescanning the entire collection for every day. */
function candidateIndex(films: TitleRecord[], region: HomeRegion) {
  const fixed = new Map<number, TitleRecord[]>();
  const holidays = new Map<string, TitleRecord[]>();
  for (const film of films) {
    for (const entry of film.dates ?? []) {
      if (entry.hidden || !isKeptDate(entry, film) || !dateVisibleInRegion(entry, region)) continue;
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
    for (let offset = -NEARBY_DAYS; offset <= NEARBY_DAYS; offset++) {
      const { year, month, day } = addDays(date, offset);
      for (const film of fixed.get(monthDay(month, day)) ?? []) candidates.add(film);
      if (month === 2 && day === 28 && !isLeapYear(year)) {
        for (const film of fixed.get(monthDay(2, 29)) ?? []) candidates.add(film);
      }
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
  return (b.film.imdb_rating ?? 0) - (a.film.imdb_rating ?? 0) || compareIds(a.film.id, b.film.id);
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

/** Hardest dates first, with nearby dates and wildcards available when exact picks run out. */
export function buildSchedule(
  films: TitleRecord[],
  year: number,
  region: HomeRegion,
  previousYear?: Schedule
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
  const dayCount = isLeapYear(year) ? 366 : 365;
  const start = { year, month: 1, day: 1 };
  for (let index = 0; index < dayCount; index++) {
    const date = addDays(start, index);
    const candidates = collect(candidatesOn(date), date, NEARBY_DAYS, region)
      .map<ScheduledPick>((pick) => ({ ...pick, kind: pick.has_exact ? 'exact' : 'nearby' }))
      .sort((a, b) => compareReasons(a, b) || byQuality(a, b));
    const exactCount = candidates.filter(({ has_exact }) => has_exact).length;
    days.push({ date, index, candidates, exactCount });
  }
  const occasionDates = new Map<string, number[]>();
  for (const { index, candidates } of days) {
    const first = candidates[0];
    if (!first || !hasDayOccasion(first.reasons)) continue;
    const dates = occasionDates.get(first.film.id) ?? [];
    dates.push(index);
    occasionDates.set(first.film.id, dates);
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
  const previous = (date: CalDate) => previousYear?.get(formatIsoDate(date))?.pick ?? null;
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
        if (pick) blockedFilms.add(pick.film.id);
      }
    }

    const blockedDirectors = new Set<string>();
    for (
      let offset = index - DIRECTOR_WINDOW_DAYS;
      offset <= index + DIRECTOR_WINDOW_DAYS;
      offset++
    ) {
      const neighbor = offset < 0 ? previousTail[offset + DIRECTOR_WINDOW_DAYS] : chosen[offset];
      if (!neighbor) continue;
      for (const name of directorKeys.get(neighbor.film.id) ?? directors(neighbor.film)) {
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

/** Cache years per list and home setting. The chain always starts in 2026. */
export function createSchedule(films: TitleRecord[], region: HomeRegion) {
  const years = new Map<number, Schedule>();
  let latest = FIRST_SCHEDULE_YEAR - 1;
  return (year: number): Schedule => {
    if (year < FIRST_SCHEDULE_YEAR && !years.has(year)) {
      years.set(year, buildSchedule(films, year, region));
    }
    while (latest < year) {
      const next = latest + 1;
      years.set(next, buildSchedule(films, next, region, years.get(latest)));
      latest = next;
    }
    return years.get(year)!;
  };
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
