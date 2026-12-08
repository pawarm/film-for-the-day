import { describe, expect, it } from 'vitest';
import { parseContent } from '../adapters';
import { buildOneRecord } from '../build';
import {
  addDays,
  easterDate,
  formatIsoDate,
  midsummerEveSweden,
  thanksgivingDate,
} from '../calendar';
import { hasPrimaryReason } from '../judgment';
import { collect, exactMatchIndex, findNextMatch } from '../pick';
import { scoreItem } from '../scoring';
import { displayReasons, nearDayTag, reasonSentence } from '../wording';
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
    expect(scoreItem(item, { year: 2026, month: 12, day: 31 }, 1)).toBeCloseTo(42.75);
    const sameYear: DateEntry = {
      date: '12-31',
      year: 1976,
      kind: 'premiere',
    };
    expect(scoreItem(sameYear, { year: 2026, month: 12, day: 30 }, 1)).toBeCloseTo(42.75);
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
    expect(res.map((r) => r.film.title)).toEqual(['Casa', 'Zoo']);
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

describe('Title card: display reasons, sentences, and next match', () => {
  const casablanca = makeTitle('tt0034583', 'Casablanca', [
    {
      date: '11-26',
      year: 1942,
      kind: 'premiere',
      description: 'World premiere 26 November 1942',
    },
    {
      date: '11-26',
      year: 1942,
      kind: 'release_us',
      description: 'US premiere 26 November 1942',
    },
  ]);

  it('shows the premieres of one day as a single reason', () => {
    const [pick] = collect([casablanca], { year: 2026, month: 11, day: 27 });
    expect(pick.reasons.length).toBe(2);
    const shown = displayReasons(pick.reasons);
    expect(shown.map((r) => r.kind)).toEqual(['premiere']);
  });

  it('keeps different facts on the same day, and merges repeats of one fact', () => {
    const t = makeTitle('t', 'T', [
      { date: '12-25', year: 1886, kind: 'birth', person: 'Michael Curtiz', role: 'director' },
      { date: '12-25', year: 1899, kind: 'birth', person: 'Humphrey Bogart', role: 'cast' },
      { date: '12-25', year: 1991, kind: 'death', person: 'Curt Bois', role: 'cast' },
      { date: '12-25', kind: 'story', description: 'The film ends on Christmas Day.' },
      { date: '12-25', kind: 'holiday', description: 'Christmas', confidence: 'medium' },
    ]);
    t.directors = ['Michael Curtiz'];
    t.cast = ['Humphrey Bogart', 'Ingrid Bergman', 'Paul Henreid', 'Curt Bois'];
    const [pick] = collect([t], { year: 2026, month: 12, day: 25 });
    expect(displayReasons(pick.reasons).map((r) => r.person ?? r.kind)).toEqual([
      'story',
      'Michael Curtiz',
      'Humphrey Bogart',
    ]);
    // Scoring still counts the whole day once, by its strongest reason.
    expect(pick.score).toBeCloseTo(58.0);
  });

  it('looks one day either side of the selected day by default', () => {
    const on = (day: number) => collect([casablanca], { year: 2026, month: 11, day });
    expect(on(24).length).toBe(0);
    expect(on(25).length).toBe(1);
    expect(on(26)[0].has_exact).toBe(true);
    expect(on(27).length).toBe(1);
    expect(on(28).length).toBe(0);
  });

  it("leaves out a birth or death already told by that person's story", () => {
    const t = makeTitle('tt0086879', 'Amadeus', [
      {
        date: '12-05',
        year: 1791,
        kind: 'event',
        description: 'Mozart died on 5 December 1791.',
        person: 'Wolfgang Amadeus Mozart',
      },
      {
        date: '12-05',
        year: 1791,
        kind: 'death',
        person: 'Wolfgang Amadeus Mozart',
        role: 'composer',
      },
      { date: '12-06', year: 1953, kind: 'birth', person: 'Tom Hulce', role: 'cast' },
    ]);
    t.cast = ['Tom Hulce'];
    const [pick] = collect([t], { year: 2026, month: 12, day: 5 });
    expect(displayReasons(pick.reasons).map((r) => r.person ?? r.kind)).toEqual([
      'Wolfgang Amadeus Mozart',
      'Tom Hulce',
    ]);
    expect(displayReasons(pick.reasons)[0].kind).toBe('event');
  });

  it('puts the selected day before a stronger nearby day', () => {
    const t = makeTitle('t', 'T', [
      { date: '06-21', year: 1976, kind: 'premiere', description: 'World premiere' },
      { date: '06-20', year: 1960, kind: 'birth', person: 'A. Actor', role: 'cast' },
    ]);
    t.cast = ['A. Actor'];
    const [pick] = collect([t], { year: 2026, month: 6, day: 20 });
    expect(pick.reasons[0].kind).toBe('premiere');
    expect(displayReasons(pick.reasons).map((r) => r.kind)).toEqual(['birth', 'premiere']);
  });

  it('writes premieres as a full sentence', () => {
    const [near] = collect([casablanca], { year: 2026, month: 11, day: 27 });
    // A nearby day isn't in the sentence; the card tags it ("Yesterday").
    expect(reasonSentence(displayReasons(near.reasons)[0])).toBe('Premiered 84 years ago.');
    const [exact] = collect([casablanca], { year: 2026, month: 11, day: 26 });
    expect(reasonSentence(displayReasons(exact.reasons)[0])).toBe('Premiered 84 years ago today.');
  });

  it('writes people and story dates as sentences', () => {
    const t = makeTitle('t', 'T', [
      {
        date: '06-21',
        year: 1965,
        kind: 'birth',
        person: 'Lana Wachowski',
        role: 'director',
        description: 'Lana Wachowski was born 21 June 1965',
      },
      {
        date: '12-24',
        year: 1945,
        kind: 'story',
        description: 'The story takes place on Christmas Eve 1945 in Bedford Falls.',
      },
      {
        date: '12-07',
        year: 1941,
        kind: 'event',
        description: 'Wikidata subject / event: Attack on Pearl Harbor (7 December 1941).',
      },
    ]);
    const sentenceOn = (month: number, day: number) =>
      reasonSentence(collect([t], { year: 2026, month, day })[0].reasons[0]);

    expect(sentenceOn(6, 21)).toBe('Lana Wachowski, who directed it, was born 61 years ago today.');
    expect(sentenceOn(12, 24)).toBe(
      'The story takes place on Christmas Eve 1945 in Bedford Falls.'
    );
    expect(sentenceOn(12, 6)).toBe(
      'The film shows the Attack on Pearl Harbor, which happened 85 years ago.'
    );
  });

  it('says "on this day" for an exact fact when the day on screen is not today', () => {
    const [exact] = collect([casablanca], { year: 2026, month: 11, day: 26 });
    expect(reasonSentence(exact.reasons[0], { isToday: false })).toBe(
      'Premiered 84 years ago on this day.'
    );
    const [dayAfter] = collect([casablanca], { year: 2026, month: 11, day: 27 });
    expect(reasonSentence(dayAfter.reasons[0], { isToday: false })).toBe('Premiered 84 years ago.');
  });

  it('tags a nearby fact with its day: relative on today, its date otherwise', () => {
    const [exact] = collect([casablanca], { year: 2026, month: 11, day: 26 });
    expect(nearDayTag(exact.reasons[0])).toBeNull();
    const [dayAfter] = collect([casablanca], { year: 2026, month: 11, day: 27 });
    expect(nearDayTag(dayAfter.reasons[0])).toBe('Yesterday');
    expect(nearDayTag(dayAfter.reasons[0], { isToday: false })).toBe('26 Nov');
    const [dayBefore] = collect([casablanca], { year: 2026, month: 11, day: 25 });
    expect(nearDayTag(dayBefore.reasons[0])).toBe('Tomorrow');
    expect(nearDayTag(dayBefore.reasons[0], { isToday: false })).toBe('26 Nov');
  });

  it('keeps a nearby story date to its description, without a trailing day', () => {
    const grinch = makeTitle('g', 'Grinch', [
      {
        date: '12-24',
        kind: 'story',
        description: 'On Christmas Eve the Grinch steals Christmas.',
      },
    ]);
    const [pick] = collect([grinch], { year: 2026, month: 12, day: 25 });
    expect(reasonSentence(pick.reasons[0], { isToday: false })).toBe(
      'On Christmas Eve the Grinch steals Christmas.'
    );
    expect(nearDayTag(pick.reasons[0], { isToday: false })).toBe('24 Dec');
  });

  it('says a US wide release opened across the US', () => {
    const t = makeTitle('w', 'W', [
      { date: '01-23', year: 1943, kind: 'release_us', country: 'US', release_stage: 'wide' },
    ]);
    const [pick] = collect([t], { year: 2026, month: 1, day: 23 }, 1, 'US');
    expect(reasonSentence(pick.reasons[0])).toBe('Opened across the US 83 years ago today.');
  });

  it('marks exactly the days that have a primary reason', () => {
    const titles = [
      casablanca,
      makeTitle('leap', 'Leap', [
        { date: '02-29', year: 1980, kind: 'birth', person: 'L', role: 'director' },
      ]),
      makeTitle('turkey', 'Turkey', [
        { kind: 'holiday', holiday_name: 'thanksgiving', description: 'Thanksgiving' },
      ]),
      makeTitle('egg', 'Egg', [{ kind: 'holiday', holiday_name: 'easter', description: 'Easter' }]),
    ];
    const hasMatch = exactMatchIndex(titles);
    const mismatches: string[] = [];
    let matchDays = 0;
    // 2026 and 2027 are ordinary years, 2028 is a leap year.
    for (let i = 0; i < 366 + 365 + 365; i++) {
      const day = addDays({ year: 2026, month: 1, day: 1 }, i);
      const expected = collect(titles, day, 0).some(hasPrimaryReason);
      if (expected) matchDays++;
      if (hasMatch(day) !== expected) mismatches.push(formatIsoDate(day));
    }
    expect(mismatches).toEqual([]);
    // Per year: the premiere, Thanksgiving, Easter; plus 29 February 2028.
    // In 2026 Thanksgiving falls on the premiere day, so that year has two days.
    expect(matchDays).toBe(9);
  });

  it('ranks a film set on the holiday above an ordinary premiere anniversary', () => {
    const turkey = makeTitle('turkey', 'Turkey', [
      { kind: 'holiday', holiday_name: 'thanksgiving', description: 'Set on Thanksgiving' },
    ]);
    // Thanksgiving 2026 is 26 November, Casablanca's 84th premiere anniversary.
    const thanksgiving = { year: 2026, month: 11, day: 26 };
    expect(collect([casablanca, turkey], thanksgiving).map((p) => p.film.id)).toEqual([
      'turkey',
      casablanca.id,
    ]);

    // A round premiere anniversary still loses: the day belongs to the holiday film.
    const roundPremiere = makeTitle('round', 'Round', [
      { date: '11-26', year: 1951, kind: 'premiere', description: 'World premiere' },
    ]);
    expect(collect([roundPremiere, turkey], thanksgiving)[0].film.id).toBe('turkey');
  });

  it('ranks a story date above a fifth premiere and a director death', () => {
    const story = makeTitle('story', 'Story', [
      { date: '12-24', kind: 'story', description: 'The story is set on Christmas Eve.' },
    ]);
    const fifth = makeTitle('fifth', 'Fifth', [
      { date: '12-24', year: 2021, kind: 'premiere', description: 'World premiere' },
    ]);
    const death = makeTitle('death', 'Death', [
      {
        date: '12-24',
        year: 1996,
        kind: 'death',
        person: 'A Director',
        role: 'director',
      },
    ]);
    const day = { year: 2026, month: 12, day: 24 };
    expect(collect([fifth, death, story], day).map((p) => p.film.id)).toEqual([
      'story',
      'fifth',
      'death',
    ]);
  });

  it('ranks a film that belongs to the day above an ordinary premiere anniversary', () => {
    const classic = makeTitle('classic', 'Classic', [
      { date: '11-26', kind: 'thematic', description: 'A classic for this day.' },
    ]);
    const day = { year: 2026, month: 11, day: 26 };
    expect(collect([casablanca, classic], day)[0].film.id).toBe('classic');

    // The day in the title counts even at calendar (medium) confidence.
    const named = makeTitle('named', 'Named', [
      {
        date: '11-26',
        kind: 'thematic',
        description: 'Star Wars Day',
        confidence: 'medium',
        match: { by: 'title' },
      },
    ]);
    expect(collect([casablanca, named], day)[0].film.id).toBe('named');

    // A hand-written themed line does too.
    const midnight = makeTitle('midnight', 'Midnight', [
      {
        date: '11-26',
        kind: 'thematic',
        description: 'Often screened at midnight.',
        confidence: 'medium',
        source: 'curated',
      },
    ]);
    expect(collect([casablanca, midnight], day)[0].film.id).toBe('midnight');

    // A loose genre or plot tie does not.
    const loose = makeTitle('loose', 'Loose', [
      { date: '11-26', kind: 'thematic', description: 'Loosely tied.', confidence: 'medium' },
    ]);
    expect(collect([casablanca, loose], day)[0].film.id).toBe(casablanca.id);
  });

  it('finds the next day with a primary reason', () => {
    const matrix = makeTitle('tt0133093', 'The Matrix', [
      { date: '03-31', year: 1999, kind: 'premiere', description: 'World premiere' },
    ]);
    const next = findNextMatch([matrix], { year: 2026, month: 11, day: 27 });
    expect(next?.date).toEqual({ year: 2027, month: 3, day: 31 });
    expect(next?.daysAhead).toBe(124);
    expect(next?.pick.film.title).toBe('The Matrix');
    expect(findNextMatch([], { year: 2026, month: 11, day: 27 })).toBeNull();
  });

  it('skips a supporting voice birthday when looking for the next match', () => {
    const trivia = makeTitle('c', 'Cinderella', [
      { date: '11-28', year: 1906, kind: 'birth', person: 'Luis van Rooten', role: 'voice' },
    ]);
    trivia.cast = ['Ilene Woods', 'Luis van Rooten'];
    const matrix = makeTitle('tt0133093', 'The Matrix', [
      { date: '03-31', year: 1999, kind: 'premiere', description: 'World premiere' },
    ]);
    const next = findNextMatch([trivia, matrix], { year: 2026, month: 11, day: 27 });
    expect(next?.pick.film.title).toBe('The Matrix');
    expect(exactMatchIndex([trivia])({ year: 2026, month: 11, day: 28 })).toBe(false);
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
    expect(matchesDay(veDay, { title: 'Five Days in Summer', plot: 'Five days' }, [])).toBe(false);
    expect(matchesDay(veDay, { title: 'A Royal Night Out', plot: 'Set on VE Day 1945' }, [])).toBe(
      true
    );
  });
});

describe('Import adapters & build record backfill', () => {
  it('parses Letterboxd CSV, IMDb CSV, and plain text tt IDs', () => {
    const lb = parseContent('Name,Year\nThe Matrix,1999\nCasablanca,1942\n');
    expect(lb.kind).toBe('letterboxd_csv');
    expect(lb.titles.length).toBe(2);
    expect(lb.titles[0].title).toBe('The Matrix');
    expect(lb.titles[0].year).toBe(1999);

    const imdb = parseContent(
      'Const,Title,Year,Title Type,Plot,Description\n' +
        'tt0133093,The Matrix,1999,Movie,A hacker questions his reality.,Watch again\n'
    );
    expect(imdb.kind).toBe('imdb_csv');
    expect(buildOneRecord({ ...imdb.titles[0], id: 'tt0133093' }).plot).toBe(
      'A hacker questions his reality.'
    );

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

  it('emits a UK premiere with country GB', () => {
    const rec = buildOneRecord(
      { id: 'tt0133093', title: 'The Matrix', year: 1999 },
      {
        id: 'tt0133093',
        label_en: 'The Matrix',
        releases: [
          {
            date: { year: 1999, month: 6, day: 11, iso: '1999-06-11' },
            precision: 11,
            country: 'United Kingdom',
            country_code: 'GB',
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
    expect(rec.dates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'release_gb',
          country: 'GB',
          date: '06-11',
          year: 1999,
        }),
      ])
    );
  });
});

describe('US premieres', () => {
  const film = (releases: Array<{ iso: string; place?: string; place_qid?: string }>) =>
    buildOneRecord(
      { id: 'tt1', title: 'Film', year: 1942 },
      {
        id: 'tt1',
        label_en: 'Film',
        releases: releases.map(({ iso, place, place_qid }) => {
          const [year, month, day] = iso.split('-').map(Number);
          return {
            date: { year, month, day, iso },
            precision: 11,
            place: place ?? 'United States',
            place_qid: place_qid ?? 'Q30',
            country: 'United States',
            country_qid: 'Q30',
          };
        }),
        directors: [],
        writers: [],
        composers: [],
        cast: [],
        subjects: [],
      },
      {}
    ).dates.filter((d) => d.kind === 'release_us');

  it('calls the first US date the premiere and a later one the wide release', () => {
    const us = film([
      { iso: '1943-01-23' },
      { iso: '1942-11-26', place: 'New York City', place_qid: 'Q60' },
    ]);
    expect(us.map((d) => [d.description, d.release_stage ?? null])).toEqual([
      ['US premiere (New York City) 26 November 1942', null],
      ['US wide release 23 January 1943', 'wide'],
    ]);
  });

  it('leaves out releases in US territories', () => {
    const us = film([
      { iso: '2023-12-01' },
      { iso: '2023-12-07', place: 'Puerto Rico', place_qid: 'Q1183' },
    ]);
    expect(us.map((d) => d.description)).toEqual(['US premiere 1 December 2023']);
  });
});

describe('World premiere', () => {
  type Rel = {
    iso: string;
    place?: string;
    place_qid?: string;
    country?: string;
    precision?: number;
  };
  const premieres = (releases: Rel[], id = 'tt9999999') =>
    buildOneRecord(
      { id, title: 'Film', year: 2024 },
      {
        id,
        label_en: 'Film',
        releases: releases.map(({ iso, place, place_qid, country, precision }) => {
          const [year, month, day] = iso.split('-').map(Number);
          return {
            date: { year, month, day, iso },
            precision: precision ?? 11,
            place: place ?? null,
            place_qid: place_qid ?? null,
            country: country ?? place ?? null,
          };
        }),
        directors: [],
        writers: [],
        composers: [],
        cast: [],
        subjects: [],
      },
      {}
    ).dates.filter((d) => d.kind === 'premiere' || d.kind.startsWith('release_'));
  const world = (releases: Rel[]) =>
    premieres(releases).find((d) => d.kind === 'premiere')?.description ?? null;

  it('names the place of a lone first release', () => {
    expect(
      world([
        { iso: '2001-07-20', place: 'Japan' },
        { iso: '2002-03-28', place: 'Poland' },
      ])
    ).toBe('World premiere (Japan) 20 July 2001');
  });

  it('names no place when several countries open the same day', () => {
    expect(
      world([
        { iso: '2024-08-15', place: 'Hungary' },
        { iso: '2024-08-15', place: 'Denmark' },
        {
          iso: '2024-08-15',
          place: 'Hong Kong',
          place_qid: 'Q8646',
          country: "People's Republic of China",
        },
      ])
    ).toBe('World premiere 15 August 2024');
  });

  it('lets the US stand for a shared first day, and a festival beat both', () => {
    expect(
      world([
        { iso: '2003-11-07', place: 'Canada' },
        { iso: '2003-11-07', place: 'United States', place_qid: 'Q30' },
      ])
    ).toBe('World premiere (United States) 7 November 2003');
    expect(
      world([
        { iso: '2013-08-30', place: 'Canada' },
        { iso: '2013-08-30', place: 'Telluride Film Festival', country: 'United States' },
      ])
    ).toBe('World premiere (Telluride Film Festival) 30 August 2013');
  });

  it('names no world premiere when an earlier release is known only by year or month', () => {
    // Pi: Sundance, January 1998 (month only), then the US release in July.
    const dates = premieres([
      { iso: '1998-01-01', place: 'Park City', precision: 10 },
      { iso: '1998-07-10', place: 'United States', place_qid: 'Q30' },
    ]);
    expect(dates.map((d) => d.description)).toEqual(['US premiere 10 July 1998']);
    // A year-only date in the same year says nothing about which came first.
    expect(
      world([
        { iso: '2001-01-01', precision: 9 },
        { iso: '2001-04-25', place: 'France' },
      ])
    ).toBe('World premiere (France) 25 April 2001');
  });

  it('uses the hand-checked dates where Wikidata has the premiere wrong', () => {
    const rocky = premieres([{ iso: '1977-06-24', place: 'Germany' }], 'tt0073629');
    expect(rocky.map((d) => d.description)).toEqual([
      'World premiere (United Kingdom) 14 August 1975',
      'UK premiere 14 August 1975',
      'US premiere 26 September 1975',
    ]);
  });
});
