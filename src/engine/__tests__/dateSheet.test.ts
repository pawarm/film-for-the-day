import { describe, expect, it } from 'vitest';
import { dateSheetRows } from '../dateSheet';
import type { TitleRecord } from '../types';

const on = { year: 2026, month: 11, day: 29 };

const cinderella: TitleRecord = {
  id: 'tt0042332',
  title: 'Cinderella',
  directors: ['Wilfred Jackson'],
  cast: ['Ilene Woods', 'Eleanor Audley', 'Luis van Rooten', 'Don Barclay'],
  dates: [
    {
      date: '02-15',
      year: 1950,
      kind: 'premiere',
      description: 'World premiere (United States) 15 February 1950',
    },
    {
      date: '02-15',
      year: 1950,
      kind: 'release_us',
      country: 'US',
      description: 'US premiere 15 February 1950',
    },
    {
      date: '11-29',
      year: 1906,
      kind: 'birth',
      person: 'Luis van Rooten',
      role: 'voice',
    },
    {
      date: '12-26',
      year: 1892,
      kind: 'birth',
      person: 'Don Barclay',
      role: 'voice',
    },
    {
      date: '01-24',
      year: 1906,
      kind: 'birth',
      person: 'Wilfred Jackson',
      role: 'director',
    },
    {
      date: '05-15',
      year: 1929,
      kind: 'birth',
      person: 'Ilene Woods',
      role: 'voice',
    },
  ],
};

describe('dateSheetRows', () => {
  it('folds a world premiere in the US with the US premiere on the same day', () => {
    const rows = dateSheetRows(cinderella, on, 'PL');
    const premieres = rows.filter((r) => r.item.date === '02-15');
    expect(premieres).toHaveLength(1);
    expect(premieres[0].items).toHaveLength(2);
    expect(premieres[0].item.kind).toBe('premiere');
    expect(premieres[0].primary).toBe(true);
  });

  it('keeps crew dates, marked as not primary', () => {
    const rows = dateSheetRows(cinderella, on, 'PL');
    const luis = rows.find((r) => r.item.person === 'Luis van Rooten');
    const don = rows.find((r) => r.item.person === 'Don Barclay');
    const director = rows.find((r) => r.item.person === 'Wilfred Jackson');
    const star = rows.find((r) => r.item.person === 'Ilene Woods');
    expect(luis?.primary).toBe(false);
    expect(don?.primary).toBe(false);
    expect(director?.primary).toBe(true);
    expect(star?.primary).toBe(true);
  });
});
