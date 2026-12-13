import { describe, expect, it } from 'vitest';
import {
  dayButtonLabel,
  holidayLabel,
  kindLabel,
  longDate,
  nextOccurrence,
  premiereDupKey,
  premierePhrase,
  shortDayMonth,
} from '../dateLabels';
import type { DateEntry } from '../types';

const fixed = (date: string): DateEntry => ({ date, kind: 'premiere' });
const holiday = (holiday_name: string): DateEntry => ({ kind: 'holiday', holiday_name });

describe('labels', () => {
  it('reads date kinds as words', () => {
    expect(kindLabel('release_us')).toBe('US premiere');
    expect(kindLabel('premiere')).toBe('World premiere');
    expect(kindLabel('birth')).toBe('Birth');
    expect(kindLabel('something_new')).toBe('something new');
  });

  it('reads holiday names as words', () => {
    expect(holidayLabel('thanksgiving')).toBe('Thanksgiving');
    expect(holidayLabel('midsummer_eve')).toBe('Midsummer Eve');
    expect(holidayLabel('new_year_eve')).toBe("New Year's Eve");
  });

  it('formats short and long dates', () => {
    const d = { year: 2027, month: 8, day: 30 };
    expect(shortDayMonth(d, { year: 2027, month: 1, day: 1 })).toBe('30 Aug');
    expect(shortDayMonth(d, { year: 2026, month: 11, day: 26 })).toBe('30 Aug 2027');
    expect(longDate(d)).toBe('30 August 2027');
  });
});

describe('dayButtonLabel', () => {
  const thursday = { year: 2026, month: 12, day: 3 };

  it('names only a day without a film', () => {
    expect(dayButtonLabel(thursday, { isToday: false, hasFilm: true })).toBe(
      'Thursday 3 December 2026'
    );
    expect(dayButtonLabel(thursday, { isToday: false, hasFilm: false })).toBe(
      'Thursday 3 December 2026, no film'
    );
  });

  it('puts today first', () => {
    expect(dayButtonLabel(thursday, { isToday: true, hasFilm: true })).toBe(
      'Thursday 3 December 2026, today'
    );
    expect(dayButtonLabel(thursday, { isToday: true, hasFilm: false })).toBe(
      'Thursday 3 December 2026, today, no film'
    );
  });

  it('says nothing about films when that is not known', () => {
    expect(dayButtonLabel(thursday, { isToday: false })).toBe('Thursday 3 December 2026');
  });
});

describe('nextOccurrence', () => {
  const nov26 = { year: 2026, month: 11, day: 26 };

  it('goes forward to next year once the date has passed', () => {
    expect(nextOccurrence(fixed('02-09'), nov26)).toEqual({ year: 2027, month: 2, day: 9 });
  });

  it('stays in this year when the date is still ahead, and counts the day itself', () => {
    expect(nextOccurrence(fixed('12-25'), nov26)).toEqual({ year: 2026, month: 12, day: 25 });
    expect(nextOccurrence(fixed('11-26'), nov26)).toEqual(nov26);
  });

  it('waits for the next leap year for 29 February', () => {
    expect(nextOccurrence(fixed('02-29'), nov26)).toEqual({ year: 2028, month: 2, day: 29 });
  });

  it('finds the date a movable holiday falls on', () => {
    expect(nextOccurrence(holiday('thanksgiving'), nov26)).toEqual(nov26);
    expect(nextOccurrence(holiday('thanksgiving'), { year: 2026, month: 11, day: 27 })).toEqual({
      year: 2027,
      month: 11,
      day: 25,
    });
    expect(nextOccurrence(holiday('easter'), nov26)).toEqual({ year: 2027, month: 3, day: 28 });
  });

  it('gives up on dates it cannot place', () => {
    expect(nextOccurrence({ kind: 'story' }, nov26)).toBeNull();
    expect(nextOccurrence(holiday('unknown_day'), nov26)).toBeNull();
  });
});

describe('premierePhrase', () => {
  it('premieres "at" a festival or cinema', () => {
    expect(premierePhrase('World premiere (2017 Toronto International Film Festival)')).toBe(
      'World premiere at the 2017 Toronto International Film Festival'
    );
    expect(premierePhrase('World premiere (Sutton Theatre, New York)')).toBe(
      'World premiere at the Sutton Theatre, New York'
    );
    expect(premierePhrase("World premiere (Grauman's Egyptian Theatre)")).toBe(
      "World premiere at Grauman's Egyptian Theatre"
    );
  });

  it('premieres "in" a place, with "the" where it belongs', () => {
    expect(premierePhrase('World premiere (Japan)')).toBe('World premiere in Japan');
    expect(premierePhrase('World premiere (New York City)')).toBe(
      'World premiere in New York City'
    );
    expect(premierePhrase('World premiere (United States)')).toBe(
      'World premiere in the United States'
    );
  });

  it('leaves other text alone', () => {
    expect(premierePhrase('World premiere')).toBe('World premiere');
    expect(premierePhrase('US premiere')).toBe('US premiere');
  });

  it('treats a world premiere in the US as the same market as a US premiere', () => {
    const world: DateEntry = {
      date: '02-15',
      year: 1950,
      kind: 'premiere',
      description: 'World premiere (United States) 15 February 1950',
    };
    const us: DateEntry = {
      date: '02-15',
      year: 1950,
      kind: 'release_us',
      country: 'US',
      description: 'US premiere 15 February 1950',
    };
    expect(premiereDupKey(world)).toBe(premiereDupKey(us));
  });

  it('keeps a festival premiere apart from a national one', () => {
    const tokyo: DateEntry = {
      date: '11-01',
      year: 2023,
      kind: 'premiere',
      description: 'World premiere (Tokyo International Film Festival) 1 November 2023',
    };
    const us: DateEntry = {
      date: '11-01',
      year: 2023,
      kind: 'release_us',
      country: 'US',
    };
    expect(premiereDupKey(tokyo)).not.toBe(premiereDupKey(us));
  });
});
