import { describe, expect, it } from 'vitest';
import { addDays, formatIsoDate, parseIsoDateString, shiftMonth } from '../calendar';
import { collectionPicks, collectionScheduleFilms } from '../collectionSchedule';
import { HOME_REGION_OPTIONS } from '../region';
import {
  buildSchedule,
  createSchedule,
  LAST_YEAR_WINDOW_DAYS,
  schedulePicks,
  yearPicks,
} from '../schedule';
import type { TitleRecord } from '../types';

function film(id: string, dates: string[], director?: string, rating = 8): TitleRecord {
  return {
    id,
    title: id,
    directors: director ? [director] : [],
    imdb_rating: rating,
    dates: dates.map((date) => ({ kind: 'premiere', date, year: 2000 })),
  };
}

const year = 2026;

describe('yearly schedule', () => {
  it('reserves the only film for the harder day and breaks ties by IMDb ID', () => {
    const scarce = film('tt0000001', ['01-01', '01-02'], undefined, 10);
    const first = film('tt0000002', ['01-02']);
    const second = film('tt0000003', ['01-02']);
    const films = [second, first, scarce];
    const schedule = buildSchedule(films, year, 'PL');
    expect(schedule.get('2026-01-01')?.pick?.film.id).toBe(scarce.id);
    expect(schedule.get('2026-01-02')?.pick?.film.id).toBe(first.id);
    expect(buildSchedule([...films].reverse(), year, 'PL')).toEqual(schedule);
  });

  it('breaks ties by the collection order before IMDb rating', () => {
    const rated = { ...film('tt0000001', ['01-02'], undefined, 9), collection_rank: 2 };
    const ranked = { ...film('tt0000002', ['01-02'], undefined, 0), collection_rank: 1 };
    const schedule = buildSchedule([rated, ranked], year, 'PL');
    expect(schedule.get('2026-01-02')?.pick?.film.id).toBe(ranked.id);
    expect(schedule.get('2026-01-02')?.candidates.map(({ film }) => film.id)).toEqual([
      ranked.id,
      rated.id,
    ]);
  });

  it('keeps every film with an occasion for it, not only the first choice', () => {
    const christmas = { kind: 'story', date: '12-25', year: 1950, confidence: 'high' };
    // Last year's showing rules out the first choice for Christmas.
    const first: TitleRecord = { ...film('tt0000001', [], undefined, 9), dates: [christmas] };
    const second = film('tt0000002', ['03-01'], undefined, 8);
    second.dates.push(christmas);
    const other = film('tt0000003', ['03-01'], undefined, 7);
    const lastYear = buildSchedule([first], year, 'PL');
    expect(lastYear.get('2026-12-25')?.pick?.film.id).toBe(first.id);
    const picks = yearPicks(lastYear, year);
    const schedule = buildSchedule([first, second, other], year + 1, 'PL', picks);
    expect(schedule.get('2027-03-01')?.pick?.film.id).toBe(other.id);
    expect(schedule.get('2027-12-25')?.pick).toMatchObject({ kind: 'exact', film: second });
  });

  it('uses the longest gap when every candidate is in cooldown', () => {
    const earlier = film('tt0000001', ['03-01', '03-20']);
    const later = film('tt0000002', ['03-10', '03-20'], undefined, 10);
    const schedule = buildSchedule([earlier, later], year, 'PL');
    expect(schedule.get('2026-03-20')?.pick?.film.id).toBe(earlier.id);
  });

  it('filters seen films in place and leaves the scheduled lead unchanged', () => {
    const first = film('tt0000001', ['01-01']);
    const second = film('tt0000002', ['01-01']);
    const schedule = buildSchedule([first, second], year, 'PL');
    const day = schedule.get('2026-01-01');
    expect(schedulePicks(day, { [first.id]: first.title }).map(({ film }) => film.id)).toEqual([
      second.id,
    ]);
    expect(schedulePicks(day, { [first.id]: first.title, [second.id]: second.title })).toEqual([]);
    expect(day?.pick?.film.id).toBe(first.id);
  });

  it('uses dates up to three days away and labels undated choices as wildcards', () => {
    const premiere = film('tt0000001', ['03-01']);
    const schedule = buildSchedule([premiere], year, 'PL');
    expect(schedule.get('2026-03-04')?.pick).toMatchObject({
      kind: 'nearby',
      reasons: [{ delta: -3 }],
    });
    expect(schedule.get('2026-03-05')?.pick).toMatchObject({ kind: 'wildcard', reasons: [] });
    expect(buildSchedule([], year, 'PL').get('2026-03-01')).toBeUndefined();
  });

  it('honors the previous-year window and seven-day director rule across the year boundary', () => {
    const films = Array.from({ length: 20 }, (_, i) =>
      film(`tt${i}`, ['12-29', '01-02'], `Director ${i % 12}`)
    );
    const getYear = createSchedule(films, 'PL');
    const second = getYear(2027);
    const first = getYear(2026);
    expect(getYear(2027)).toBe(second);
    expect(second.get('2027-01-02')?.pick).toBeTruthy();
    for (const [iso, { pick }] of second) {
      if (!pick) continue;
      const date = parseIsoDateString(iso);
      for (let days = 1; days <= 7; days++) {
        const earlier = addDays(date, -days);
        const earlierPick = (earlier.year === 2027 ? second : first).get(
          formatIsoDate(earlier)
        )?.pick;
        expect(earlierPick?.film.directors?.[0]).not.toBe(pick.film.directors?.[0]);
      }
      for (let offset = -LAST_YEAR_WINDOW_DAYS; offset <= LAST_YEAR_WINDOW_DAYS; offset++) {
        const prior = addDays(shiftMonth(date, -12), offset);
        expect(first.get(formatIsoDate(prior))?.pick?.film.id).not.toBe(pick.film.id);
      }
    }
    // Last year's picks alone carry both rules into the next year.
    const known = { 2026: yearPicks(first, 2026) };
    expect(createSchedule(films, 'PL', known)(2027)).toEqual(second);
  });

  it('restores dated picks and alternatives without building the year, including leap day', () => {
    const first = film('tt0000001', ['02-29', '03-01'], undefined, 10);
    const second = film('tt0000002', ['03-01']);
    const films = [first, second];
    const full = buildSchedule(films, 2028, 'PL');
    const built: number[] = [];
    const saved = createSchedule(films, 'PL', { 2028: yearPicks(full, 2028) }, (y) =>
      built.push(y)
    );

    for (const iso of ['2028-02-29', '2028-03-01', '2028-03-02']) {
      const date = parseIsoDateString(iso);
      const day = saved.day(date);
      expect(day).toEqual(full.get(iso));
      expect(saved.day(date)).toBe(day);
    }
    const march = parseIsoDateString('2028-03-01');
    expect(saved.day(march)?.pick?.film.id).toBe(second.id);
    expect(saved.hasMatch(march, { [second.id]: second.title })).toBe(true);
    expect(saved.hasMatch(march, { [second.id]: second.title, [first.id]: first.title })).toBe(
      false
    );
    expect(built).toEqual([]);
  });

  it('uses the saved ID for a wildcard dot but rebuilds its year for the ordered alternatives', () => {
    const films = [film('tt0000001', []), film('tt0000002', [])];
    const full = buildSchedule(films, year, 'PL');
    const built: number[] = [];
    const saved = createSchedule(films, 'PL', { [year]: yearPicks(full, year) }, (y) =>
      built.push(y)
    );
    const date = parseIsoDateString('2026-01-02');
    expect(saved.hasMatch(date, {})).toBe(true);
    expect(built).toEqual([]);
    expect(saved.day(date)).toEqual(full.get(formatIsoDate(date)));
    expect(built).toEqual([year]);
  });

  it('builds a year from known picks for the year before rather than from 2026', () => {
    const first = film('tt0000001', ['01-02'], 'One', 9);
    const second = film('tt0000002', ['01-02'], 'Two', 8);
    const films = [first, second];
    // Not what 2027 would pick: the known picks win, so 2027 was not built.
    const known = Array.from({ length: 365 }, (_, index) => (index === 1 ? first.id : ''));
    const getYear = createSchedule(films, 'PL', { 2027: known });
    expect(getYear(2028).get('2028-01-02')?.pick?.film.id).toBe(second.id);
    expect(getYear(2028)).toEqual(buildSchedule(films, 2028, 'PL', known));
  });

  it('tells which years it builds, and not those built from known picks', () => {
    const films = [film('tt0000001', ['01-02'], 'One'), film('tt0000002', ['01-03'], 'Two')];
    const built: number[] = [];
    const chain = createSchedule(films, 'PL', {}, (year, picks) => {
      built.push(year);
      expect(picks).toEqual(yearPicks(chain(year), year));
    });
    chain(2028);
    chain(2025);
    expect(built).toEqual([2026, 2027, 2028]);

    const later: number[] = [];
    const known = { 2027: yearPicks(chain(2027), 2027) };
    const getYear = createSchedule(films, 'PL', known, (year) => later.push(year));
    expect(getYear(2028)).toEqual(chain(2028));
    expect(later).toEqual([2028]);
  });

  it('builds from 2026 when known picks do not fit the list', () => {
    const films = [film('tt0000001', ['01-02'], 'One'), film('tt0000002', ['01-03'], 'Two')];
    const chain = createSchedule(films, 'PL');
    const stranger = Array.from({ length: 365 }, () => 'tt9999999');
    expect(createSchedule(films, 'PL', { 2027: stranger })(2028)).toEqual(chain(2028));
    expect(createSchedule(films, 'PL', { 2027: ['tt0000001'] })(2028)).toEqual(chain(2028));
  });

  it("works out each home's collection picks from two years back to the next year", () => {
    const titles = [
      film('tt0000001', ['01-02'], 'One'),
      { ...film('tt0000002', ['01-03'], 'Two'), collection_regions: ['PL'] },
    ];
    const picks = collectionPicks(titles, 2029);
    expect(Object.keys(picks)).toEqual(HOME_REGION_OPTIONS.map(({ id }) => id));
    for (const { id: home } of HOME_REGION_OPTIONS) {
      const chain = createSchedule(collectionScheduleFilms(titles, home), home);
      expect(Object.keys(picks[home] ?? {})).toEqual(['2027', '2028', '2029', '2030']);
      for (const year of [2027, 2028, 2029, 2030]) {
        expect(picks[home]?.[year]).toEqual(yearPicks(chain(year), year));
      }
    }
    expect(collectionScheduleFilms(titles, 'US').map(({ id }) => id)).toEqual(['tt0000001']);
    expect(Object.keys(collectionPicks(titles, 2026).PL ?? {})).toEqual(['2026', '2027']);
  });
});
