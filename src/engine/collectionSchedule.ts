import { FIRST_SCHEDULE_YEAR } from './calendar';
import { collectionFilmsInRegion, HOME_REGION_OPTIONS, type HomeRegion } from './region';
import { createSchedule, yearPicks, type PicksByYear } from './schedule';
import { withCurrentCalendarNames } from './themed';
import { withoutSeries } from './titleTypes';
import type { TitleRecord } from './types';

/** Each home's collection picks, worked out when the app is built. */
export type CollectionPicks = Readonly<Partial<Record<HomeRegion, PicksByYear>>>;

/** The collection films a home's schedule draws from. */
export function collectionScheduleFilms(titles: TitleRecord[], home: HomeRegion): TitleRecord[] {
  return withCurrentCalendarNames(withoutSeries(collectionFilmsInRegion(titles, home)).films);
}

/**
 * Each home's picks from two years before `year` to the year after it. A page
 * opened up to two years after `year` then builds only this year and last
 * year, which the day strip can reach, instead of every year since 2026.
 */
export function collectionPicks(titles: TitleRecord[], year: number): CollectionPicks {
  const picks: Partial<Record<HomeRegion, PicksByYear>> = {};
  for (const { id: home } of HOME_REGION_OPTIONS) {
    const schedule = createSchedule(collectionScheduleFilms(titles, home), home);
    const byYear: Record<number, string[]> = {};
    for (let y = Math.max(FIRST_SCHEDULE_YEAR, year - 2); y <= year + 1; y++) {
      byYear[y] = yearPicks(schedule(y), y);
    }
    picks[home] = byYear;
  }
  return picks;
}
