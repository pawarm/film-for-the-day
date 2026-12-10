import { describe, expect, it } from 'vitest';
import { addDays, formatIsoDate, parseIsoDateString, shiftMonth } from '../calendar';
import { buildSchedule, createSchedule, LAST_YEAR_WINDOW_DAYS, schedulePicks } from '../schedule';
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
  });
});
