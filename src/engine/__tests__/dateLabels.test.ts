import { describe, expect, it } from 'vitest';
import {
  holidayLabel,
  kindLabel,
  longDate,
  nextOccurrence,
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
    // 27 Nov 2026 is a Friday.
    expect(nextOccurrence(holiday('monday'), { year: 2026, month: 11, day: 27 })).toEqual({
      year: 2026,
      month: 11,
      day: 30,
    });
  });

  it('gives up on dates it cannot place', () => {
    expect(nextOccurrence({ kind: 'story' }, nov26)).toBeNull();
    expect(nextOccurrence(holiday('unknown_day'), nov26)).toBeNull();
  });
});
