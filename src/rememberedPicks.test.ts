// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createSchedule, type YearPicks } from './engine/schedule';
import type { TitleRecord } from './engine/types';
import { readPref, writePref } from './prefs';
import { rememberedPicks } from './rememberedPicks';

afterEach(() => {
  localStorage.clear();
});

function film(id: string, date: string, director: string): TitleRecord {
  return {
    id,
    title: id,
    directors: [director],
    imdb_rating: 8,
    dates: [{ kind: 'premiere', date, year: 2000 }],
  };
}

const films = [
  film('tt0000001', '01-02', 'One'),
  film('tt0000002', '01-03', 'Two'),
  film('tt0000003', '06-15', 'Three'),
];

/** A page load: the years it built, and the schedule it shows. */
function visit(list: TitleRecord[], year: number, home: 'PL' | 'US' = 'PL') {
  const built: number[] = [];
  const { known, remember } = rememberedPicks(list, home);
  const schedule = createSchedule(list, home, known, (builtYear: number, picks: YearPicks) => {
    built.push(builtYear);
    remember(builtYear, picks);
  })(year);
  return { built, schedule };
}

describe('picks kept for your list', () => {
  it('let a later visit build only its own year, with the same films as the whole chain', () => {
    expect(visit(films, 2028).built).toEqual([2026, 2027, 2028]);
    const later = visit(films, 2028);
    expect(later.built).toEqual([2028]);
    expect(later.schedule).toEqual(createSchedule(films, 'PL')(2028));
    expect(visit(films, 2029).built).toEqual([2029]);
  });

  it('are not used for other films, another home or another engine', () => {
    visit(films, 2028);
    expect(visit(films.slice(0, 2), 2028).built).toEqual([2026, 2027, 2028]);
    expect(visit(films, 2028, 'US').built).toEqual([2026, 2027, 2028]);
    // Each list replaces the one kept before; each home is kept alongside.
    expect(visit(films, 2028, 'PL').built).toEqual([2026, 2027, 2028]);
    expect(visit(films, 2028, 'US').built).toEqual([2028]);

    const saved = JSON.parse(readPref('schedulePicks')!);
    writePref('schedulePicks', JSON.stringify({ ...saved, version: 'an older engine' }));
    expect(visit(films, 2028).built).toEqual([2026, 2027, 2028]);
  });

  it('keep only the last three years', () => {
    visit(films, 2030);
    const saved = JSON.parse(readPref('schedulePicks')!);
    expect(Object.keys(saved.homes.PL)).toEqual(['2028', '2029', '2030']);
    expect(visit(films, 2030).built).toEqual([2030]);
    expect(visit(films, 2029).built).toEqual([2029]);
  });

  it('are ignored when the stored entry is not readable', () => {
    writePref('schedulePicks', '{not json');
    expect(visit(films, 2027).built).toEqual([2026, 2027]);
    writePref('schedulePicks', JSON.stringify({ homes: 'nothing' }));
    expect(visit(films, 2027).built).toEqual([2026, 2027]);
    expect(visit(films, 2027).built).toEqual([2027]);
  });
});
