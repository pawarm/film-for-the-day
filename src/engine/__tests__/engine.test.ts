import { describe, expect, it } from 'vitest';
import { parseContent } from '../adapters';
import { buildOneRecord } from '../build';
import {
  collect,
  easterDate,
  generateIcsCalendar,
  midsummerEveSweden,
  scoreItem,
  thanksgivingDate,
} from '../pick';
import { matchesDay } from '../themed';
import type { DateEntry, TitleRecord } from '../types';

function makeTitle(id: string, title: string, dates: DateEntry[]): TitleRecord {
  return {
    id,
    title,
    dates,
  };
}

describe('Anniversary & New Year boundary tests', () => {
  it('uses the occurrence year for near misses across New Year', () => {
    const jan1: DateEntry = {
      date: '01-01',
      year: 1990,
      kind: 'premiere',
      description: 'World premiere 1 January 1990',
    };
    const res1 = collect([makeTitle('tt1', 'X', [jan1])], {
      year: 2026,
      month: 12,
      day: 31,
    });
    expect(res1.length).toBe(1);
    expect(res1[0].reasons[0].text).toContain('37th anniversary');

    const dec31: DateEntry = {
      date: '12-31',
      year: 1990,
      kind: 'premiere',
      description: 'World premiere 31 December 1990',
    };
    const res2 = collect([makeTitle('tt1', 'X', [dec31])], {
      year: 2027,
      month: 1,
      day: 1,
    });
    expect(res2[0].reasons[0].text).toContain('36th anniversary');
  });

  it('awards round anniversary bonus across New Year', () => {
    const item: DateEntry = {
      date: '01-01',
      year: 1977,
      kind: 'premiere',
      description: 'P',
    };
    expect(scoreItem(item, { year: 2026, month: 12, day: 31 }, 1)).toBeCloseTo(
      42.75
    );
    const sameYear: DateEntry = {
      date: '12-31',
      year: 1976,
      kind: 'premiere',
    };
    expect(
      scoreItem(sameYear, { year: 2026, month: 12, day: 30 }, 1)
    ).toBeCloseTo(42.75);
  });

  it('handles Feb 29 (leap day) in non-leap years as a nearby match around Feb 28 / Mar 1', () => {
    const leapBirth: DateEntry = {
      date: '02-29',
      year: 1980,
      kind: 'birth',
      person: 'Leap Director',
      role: 'director',
    };
    // 2026 is not a leap year; on 2026-02-28 it should still surface as nearby
    const resNonLeap = collect([makeTitle('ttLeap', 'Leap Film', [leapBirth])], {
      year: 2026,
      month: 2,
      day: 28,
    });
    expect(resNonLeap.length).toBe(1);
    expect(resNonLeap[0].has_exact).toBe(false);

    // 2028 is a leap year; on 2028-02-29 it is an exact match
    const resLeap = collect([makeTitle('ttLeap', 'Leap Film', [leapBirth])], {
      year: 2028,
      month: 2,
      day: 29,
    });
    expect(resLeap.length).toBe(1);
    expect(resLeap[0].has_exact).toBe(true);
  });
});

describe('Same-day score deduplication tests', () => {
  it('does not stack duplicate release kinds on the same day', () => {
    const zoo = makeTitle(
      'a',
      'Zoo',
      ['release_pl', 'release_us', 'release_imdb'].map((k) => ({
        date: '11-26',
        year: 2025,
        kind: k,
        description: k,
      }))
    );
    const casa = makeTitle('b', 'Casa', [
      {
        date: '11-26',
        year: 1942,
        kind: 'premiere',
        description: 'World premiere (New York City) 26 November 1942',
      },
    ]);
    const res = collect([zoo, casa], { year: 2026, month: 11, day: 26 });
    expect(res.map((r) => r.title)).toEqual(['Casa', 'Zoo']);
    expect(res[0].score).toBeCloseTo(55.0);
    expect(res[1].score).toBeCloseTo(50.0);
    expect(res[1].reasons.length).toBe(3);
  });

  it('does not stack curated and calendar hits on the same day', () => {
    const elf = makeTitle('e', 'Elf', [
      {
        date: '12-24',
        kind: 'story',
        description: 'Christmas Eve in NYC',
        confidence: 'high',
      },
      {
        date: '12-24',
        kind: 'holiday',
        description: 'Christmas Eve',
        confidence: 'medium',
      },
    ]);
    const res = collect([elf], { year: 2026, month: 12, day: 24 });
    expect(res[0].score).toBeCloseTo(58.0);
    expect(res[0].reasons.length).toBe(2);
  });

  it('combines distinct calendar days', () => {
    const t = makeTitle('t', 'T', [
      {
        date: '12-24',
        year: 2000,
        kind: 'story',
        description: 'Christmas Eve',
      },
      {
        date: '12-25',
        year: 2000,
        kind: 'story',
        description: 'Christmas',
      },
    ]);
    const res = collect([t], { year: 2026, month: 12, day: 24 });
    expect(res[0].score).toBeCloseTo(58.0 + 0.3 * (58.0 * 0.45));
  });
});

describe('Movable holidays & calendar matching', () => {
  it('computes Thanksgiving, Easter, and Swedish Midsummer accurately', () => {
    expect(thanksgivingDate(2026)).toEqual({ year: 2026, month: 11, day: 26 });
    expect(easterDate(2026)).toEqual({ year: 2026, month: 4, day: 5 });
    expect(midsummerEveSweden(2026)).toEqual({ year: 2026, month: 6, day: 19 });
  });

  it('matches themed days with word boundaries', () => {
    const veDay = {
      id: 'europe_day',
      name: 'VE Day',
      date: '05-08',
      keywords: ['ve day'],
    };
    expect(
      matchesDay(veDay, { title: 'Five Days in Summer', plot: 'Five days' }, [])
    ).toBe(false);
    expect(
      matchesDay(veDay, { title: 'A Royal Night Out', plot: 'Set on VE Day 1945' }, [])
    ).toBe(true);
  });
});

describe('Import adapters & build record backfill', () => {
  it('parses Letterboxd CSV, IMDb CSV, and plain text tt IDs', () => {
    const lb = parseContent('Name,Year\nThe Matrix,1999\nCasablanca,1942\n');
    expect(lb.kind).toBe('letterboxd_csv');
    expect(lb.titles.length).toBe(2);
    expect(lb.titles[0].title).toBe('The Matrix');
    expect(lb.titles[0].year).toBe(1999);

    const txt = parseContent('# comment\ntt0133093\nhttps://www.imdb.com/title/tt0034583/\n');
    expect(txt.kind).toBe('text_ids');
    expect(txt.titles.map((t) => t.id)).toEqual(['tt0133093', 'tt0034583']);
  });

  it('backfills title and year from Wikidata film cache when imported as raw tt ID', () => {
    const rec = buildOneRecord(
      { id: 'tt0133093', title: 'tt0133093', year: null },
      {
        id: 'tt0133093',
        label_en: 'The Matrix',
        label_pl: 'Matrix',
        releases: [
          {
            date: { year: 1999, month: 3, day: 31, iso: '1999-03-31' },
            precision: 11,
          },
        ],
        directors: [],
        writers: [],
        composers: [],
        cast: [],
        subjects: [],
      },
      {}
    );
    expect(rec.title).toBe('The Matrix');
    expect(rec.title_pl).toBe('Matrix');
    expect(rec.year).toBe(1999);
  });

  it('generates valid iCalendar (.ics) output', () => {
    const t = makeTitle('tt0133093', 'The Matrix', [
      {
        date: '03-31',
        year: 1999,
        kind: 'premiere',
        description: 'World premiere 31 March 1999',
      },
    ]);
    const ics = generateIcsCalendar([t], 2026, 3, 'sample');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260331');
    expect(ics).toContain('The Matrix');
  });
});
