import { describe, expect, it } from 'vitest';
import { compareNextFilmDates, nextFilmDate, shortFactLabel } from '../nextDate';
import type { DateEntry, TitleRecord } from '../types';

const film = (dates: DateEntry[]): TitleRecord => ({ id: 'tt1', title: 'Film', dates });
const on = { year: 2026, month: 11, day: 30 };

describe('nextFilmDate', () => {
  it('wraps into next year when every date this year has passed', () => {
    const next = nextFilmDate(film([{ date: '01-01', year: 2000, kind: 'story' }]), on, 'PL');
    expect(next?.date).toEqual({ year: 2027, month: 1, day: 1 });
  });

  it('takes the soonest date that counts, not a stronger one later', () => {
    const next = nextFilmDate(
      film([
        { date: '12-01', year: 1906, kind: 'birth', person: 'A', role: 'director' },
        {
          date: '02-15',
          year: 1950,
          kind: 'premiere',
          description: 'World premiere 15 February 1950',
        },
      ]),
      on,
      'PL'
    );
    expect(next?.item.kind).toBe('birth');
    expect(next?.date).toEqual({ year: 2026, month: 12, day: 1 });
  });

  it('prefers a premiere over a round crew anniversary that scores higher', () => {
    const next = nextFilmDate(
      film([
        { date: '12-01', year: 2001, kind: 'death', person: 'A', role: 'writer' },
        {
          date: '02-15',
          year: 1950,
          kind: 'premiere',
          description: 'World premiere 15 February 1950',
        },
      ]),
      on,
      'PL'
    );
    expect(next?.item.kind).toBe('premiere');
  });

  it('when two reasons score the same, takes the sooner', () => {
    const next = nextFilmDate(
      film([
        { date: '02-18', year: 1964, kind: 'birth', person: 'A', role: 'director' },
        { date: '12-05', year: 1964, kind: 'birth', person: 'B', role: 'director' },
      ]),
      on,
      'PL'
    );
    expect(next?.item.person).toBe('B');
    expect(next?.date).toEqual({ year: 2026, month: 12, day: 5 });
  });

  it('counts the day itself as 0 days away', () => {
    const next = nextFilmDate(film([{ date: '11-30', year: 2000, kind: 'story' }]), on, 'PL');
    expect(next?.daysAway).toBe(0);
  });

  it('skips hidden dates and premieres that do not count at home', () => {
    const t = film([
      { date: '12-01', year: 2023, kind: 'release_pl', country: 'PL' },
      { date: '12-05', year: 2023, kind: 'story', hidden: true },
      { date: '12-07', year: 2023, kind: 'release_us', country: 'US' },
    ]);
    // In the UK the Polish premiere doesn't count, but the US one does.
    expect(nextFilmDate(t, on, 'GB')?.item.kind).toBe('release_us');
    expect(nextFilmDate(t, on, 'PL')?.item.kind).toBe('release_pl');
  });

  it('prefers the strongest date when several fall on the same day', () => {
    const next = nextFilmDate(
      film([
        { date: '12-01', year: 1990, kind: 'birth', person: 'Extra', role: 'cast' },
        { date: '12-01', year: 2023, kind: 'release_pl', country: 'PL' },
      ]),
      on,
      'PL'
    );
    expect(next?.item.kind).toBe('release_pl');
  });

  it('is null for a film with no date that counts', () => {
    expect(nextFilmDate(film([]), on, 'PL')).toBeNull();
    expect(
      nextFilmDate(film([{ date: '12-01', kind: 'story', hidden: true }]), on, 'PL')
    ).toBeNull();
    expect(
      nextFilmDate(
        film([{ date: '12-01', year: 1906, kind: 'birth', person: 'A', role: 'writer' }]),
        on,
        'PL'
      )
    ).toBeNull();
  });
});

describe('shortFactLabel', () => {
  it('says a date in a few words', () => {
    expect(shortFactLabel({ date: '06-12', kind: 'birth', person: 'Takashi Yamazaki' })).toBe(
      'Takashi Yamazaki born'
    );
    expect(shortFactLabel({ date: '03-01', kind: 'death', person: 'X' })).toBe('X died');
    expect(shortFactLabel({ date: '12-01', kind: 'release_us' })).toBe('US premiere');
    expect(shortFactLabel({ date: '', kind: 'holiday', holiday_name: 'christmas_eve' })).toBe(
      'Christmas Eve'
    );
    expect(shortFactLabel({ date: '12-24', kind: 'story' })).toBe('Story date');
  });
});

describe('compareNextFilmDates', () => {
  it('sorts by how soon, then by score, and puts missing dates last', () => {
    const christmas = {
      date: { year: 2026, month: 12, day: 25 },
      daysAway: 25,
      item: { date: '12-25', kind: 'story' } as DateEntry,
      score: 58,
    };
    const premiere = {
      date: { year: 2026, month: 12, day: 1 },
      daysAway: 1,
      item: { date: '12-01', kind: 'premiere' } as DateEntry,
      score: 55,
    };
    const voice = {
      date: { year: 2026, month: 12, day: 2 },
      daysAway: 2,
      item: { date: '12-02', kind: 'birth' } as DateEntry,
      score: 22,
    };
    const ranked = [voice, premiere, christmas, null].sort(compareNextFilmDates);
    expect(ranked.map((r) => r?.daysAway ?? null)).toEqual([1, 2, 25, null]);
  });
});
