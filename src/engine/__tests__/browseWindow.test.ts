import { describe, expect, it } from 'vitest';
import { canBrowseDate, oldestBrowseDate, parseIsoDateString } from '../calendar';

const day = parseIsoDateString;

describe('archive window', () => {
  it('stops at 1 January 2026 while that is less than a year back', () => {
    expect(oldestBrowseDate(day('2026-12-12'))).toEqual(day('2026-01-01'));
    expect(oldestBrowseDate(day('2026-12-31'))).toEqual(day('2026-01-01'));
    expect(oldestBrowseDate(day('2027-01-01'))).toEqual(day('2026-01-01'));
  });

  it('reaches one calendar year back once the first year has passed', () => {
    expect(oldestBrowseDate(day('2027-01-02'))).toEqual(day('2026-01-02'));
    expect(oldestBrowseDate(day('2027-05-31'))).toEqual(day('2026-05-31'));
  });

  it('keeps 28 February a year after a leap day', () => {
    expect(oldestBrowseDate(day('2028-02-29'))).toEqual(day('2027-02-28'));
  });

  it('keeps today available on a clock set before the archive begins', () => {
    expect(oldestBrowseDate(day('2025-06-15'))).toEqual(day('2025-06-15'));
    expect(canBrowseDate(day('2025-06-15'), day('2025-06-15'))).toBe(true);
    expect(canBrowseDate(day('2025-06-14'), day('2025-06-15'))).toBe(false);
  });

  it('allows the floor and today, but not the day before or after', () => {
    const today = day('2026-12-12');
    expect(canBrowseDate(day('2026-01-01'), today)).toBe(true);
    expect(canBrowseDate(day('2025-12-31'), today)).toBe(false);
    expect(canBrowseDate(today, today)).toBe(true);
    expect(canBrowseDate(day('2026-12-13'), today)).toBe(false);
  });
});
