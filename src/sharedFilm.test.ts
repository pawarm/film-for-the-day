import { describe, expect, it } from 'vitest';
import { sharedFilmPicks } from './sharedFilm';
import type { TitleRecord } from './engine/types';

const godzilla: TitleRecord = {
  id: 'tt23289160',
  title: 'Godzilla Minus One',
  dates: [{ date: '12-01', year: 2023, kind: 'release_pl', country: 'PL' }],
};

describe('sharedFilmPicks', () => {
  it('uses your home country when the film counts there', () => {
    const [pick] = sharedFilmPicks(godzilla, { year: 2026, month: 12, day: 1 }, 'PL');
    expect(pick.reasons[0].kind).toBe('release_pl');
  });

  it("still says why it was shared when the reason is another country's premiere", () => {
    const picks = sharedFilmPicks(godzilla, { year: 2026, month: 12, day: 1 }, 'GB');
    expect(picks.map((p) => p.film.id)).toEqual(['tt23289160']);
  });

  it('is empty when the film has nothing near the day', () => {
    expect(sharedFilmPicks(godzilla, { year: 2026, month: 6, day: 1 }, 'PL')).toEqual([]);
  });

  it('can open an explicit nearby or wildcard recommendation', () => {
    const date = { year: 2026, month: 12, day: 4 };
    expect(sharedFilmPicks(godzilla, date, 'PL', 'nearby')).toMatchObject([
      { kind: 'nearby', reasons: [{ delta: -3 }] },
    ]);
    expect(sharedFilmPicks(godzilla, date, 'PL', 'wildcard')).toMatchObject([
      { kind: 'wildcard', reasons: [] },
    ]);
  });
});
