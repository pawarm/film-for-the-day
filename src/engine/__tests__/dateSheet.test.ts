import { describe, expect, it } from 'vitest';
import collectionDates from '../../../lists/collection/dates.json';
import { applyDateEdits, hideDate, visibleDates } from '../dateEdits';
import { dateSheetRows, shownDateCount } from '../dateSheet';
import type { HomeRegion } from '../region';
import type { DateEntry, DatesDataset, TitleRecord } from '../types';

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

  it('keeps a director and the star, and leaves supporting voices off', () => {
    const rows = dateSheetRows(cinderella, on, 'PL');
    const people = rows.map((r) => r.item.person);
    expect(people).toContain('Wilfred Jackson');
    expect(people).toContain('Ilene Woods');
    expect(people).not.toContain('Luis van Rooten');
    expect(people).not.toContain('Don Barclay');
  });

  it('groups both sources for Network’s nationwide premiere', () => {
    const film = sampleFilm('tt0074958');
    const rows = dateSheetRows(film, on, 'PL').filter((row) => row.item.date === '11-27');

    expect(rows).toHaveLength(1);
    expect(rows[0].item.description).toMatch(/^US nationwide premiere/);
    expect(rows[0].items.map((item) => item.source)).toEqual(['tmdb', 'imdb']);

    const hidden = hideRow(film, rows[0].items);
    expect(shownDateCount(hidden, on, 'PL')).toBe(shownDateCount(film, on, 'PL') - 1);
    expect(dateSheetRows(hidden, on, 'PL').find((row) => row.item.date === '11-27')?.hidden).toBe(
      true
    );
  });

  it('keeps an unplaced IMDb date separate when the full date has multiple markets or a venue', () => {
    const imdb: DateEntry = { date: '02-15', year: 1950, kind: 'release_imdb', source: 'imdb' };
    const us: DateEntry = { ...imdb, kind: 'release_us' };
    const uk: DateEntry = { ...imdb, kind: 'release_gb' };
    const festival: DateEntry = {
      ...imdb,
      kind: 'premiere',
      description: 'World premiere (Berlin International Film Festival)',
    };

    // The UK date is invisible in Poland, but still makes the IMDb match ambiguous.
    for (const dates of [
      [imdb, us, uk],
      [imdb, festival],
      [imdb, { ...us, year: 1951 }],
    ]) {
      expect(dateSheetRows({ ...cinderella, dates }, on, 'PL')).toHaveLength(2);
    }
  });
});

const sample = collectionDates as unknown as DatesDataset;

function sampleFilm(id: string): TitleRecord {
  const film = sample.titles.find((t) => t.id === id);
  if (!film) throw new Error(`missing ${id}`);
  return film;
}

/** Visible rows, the number the detail sheet prints next to Dates. */
function sheetShown(film: TitleRecord, region: HomeRegion): number {
  return dateSheetRows(film, on, region).filter((row) => !row.hidden).length;
}

/** Hide every record in a sheet row, the way the eye button does. */
function hideRow(film: TitleRecord, items: DateEntry[]): TitleRecord {
  const edits = items.reduce((acc, item) => hideDate(acc, film.id, item), {});
  return applyDateEdits([film], edits)[0];
}

describe('films list date count', () => {
  const greenMile = sampleFilm('tt0120689');

  it('matches the sheet for The Green Mile, with the same-day premieres folded', () => {
    expect(greenMile.dates).toHaveLength(7);
    const listCount = shownDateCount(greenMile, on, 'PL');
    const sheetCount = sheetShown(greenMile, 'PL');
    expect(listCount).toBe(sheetCount);
    expect(listCount).toBe(6);
  });

  it('drops both counts by one when the collapsed premiere row is hidden', () => {
    const premiere = dateSheetRows(greenMile, on, 'PL').find((row) =>
      row.items.some((item) => item.kind === 'premiere')
    );
    expect(premiere?.items.map((item) => item.kind).sort()).toEqual(['premiere', 'release_us']);

    const hidden = hideRow(greenMile, premiere!.items);
    const listCount = shownDateCount(hidden, on, 'PL');
    const sheetCount = sheetShown(hidden, 'PL');
    expect(listCount).toBe(sheetCount);
    expect(listCount).toBe(shownDateCount(greenMile, on, 'PL') - 1);
    expect(sheetCount).toBe(sheetShown(greenMile, 'PL') - 1);
    expect(listCount).toBe(5);

    const hiddenRows = dateSheetRows(hidden, on, 'PL').filter((row) => row.hidden);
    expect(hiddenRows).toHaveLength(1);
    expect(hiddenRows[0].items).toHaveLength(2);
  });

  it('leaves out a premiere the sheet omits for this home', () => {
    const angry = sampleFilm('tt0050083');
    expect(visibleDates(angry.dates).some((item) => item.kind === 'release_gb')).toBe(true);
    expect(
      dateSheetRows(angry, on, 'PL').some((row) =>
        row.items.some((item) => item.kind === 'release_gb')
      )
    ).toBe(false);
    expect(
      dateSheetRows(angry, on, 'GB').some((row) =>
        row.items.some((item) => item.kind === 'release_gb')
      )
    ).toBe(true);

    expect(shownDateCount(angry, on, 'PL')).toBe(sheetShown(angry, 'PL'));
    expect(shownDateCount(angry, on, 'GB')).toBe(sheetShown(angry, 'GB'));
    expect(shownDateCount(angry, on, 'GB')).toBe(shownDateCount(angry, on, 'PL') + 1);
    expect(visibleDates(angry.dates).length).toBeGreaterThan(shownDateCount(angry, on, 'PL'));
  });
});
