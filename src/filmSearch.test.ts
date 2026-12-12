import { describe, expect, it } from 'vitest';
import { indexFilmSearch, searchFilms } from './filmSearch';
import type { TitleRecord } from './engine/types';

const film = (fields: Partial<TitleRecord> & { id: string; title: string }): TitleRecord => ({
  dates: [],
  ...fields,
});

const index = indexFilmSearch([
  film({
    id: 'tt0363163',
    title: 'Downfall',
    original_title: 'Der Untergang',
    title_pl: 'Upadek',
    directors: ['Oliver Hirschbiegel'],
    year: 2004,
  }),
  film({
    id: 'tt0074958',
    title: 'Network',
    original_title: 'Network',
    title_pl: 'Sieć',
    year: 1976,
  }),
  film({ id: 'tt0084787', title: 'The Thing', year: 1982 }),
  film({ id: 'tt0905372', title: 'The Thing', year: 2011 }),
  film({ id: 'tt1856101', title: 'Blade Runner 2049', year: 2017 }),
  film({ id: 'tt8579674', title: '1917', year: 2019 }),
]);

const titles = (query: string) => searchFilms(index, query).map(({ film }) => film.title);

describe('film search', () => {
  it('finds a film by its English, original or Polish title', () => {
    expect(titles('downfall')).toEqual(['Downfall']);
    expect(titles('Der Untergang')).toEqual(['Downfall']);
    expect(titles('upadek')).toEqual(['Downfall']);
  });

  it('still forgives a typo in the original title', () => {
    expect(titles('Der Untregang')).toEqual(['Downfall']);
  });

  it('uses the year to narrow results for films with the same title', () => {
    const years = (query: string) => searchFilms(index, query).map(({ film }) => film.year);
    expect(years('The Thing')).toEqual([1982, 2011]);
    expect(years('The Thing 1982')).toEqual([1982]);
    expect(years('The Thing (2011)')).toEqual([2011]);
    expect(years('The Thing 1983')).toEqual([]);
  });

  it('combines an exact year with localized titles, typos and IMDb IDs', () => {
    expect(titles('Network 1976')).toEqual(['Network']);
    expect(titles('Netwrok 1976')).toEqual(['Network']);
    expect(titles('Der Untregang 2004')).toEqual(['Downfall']);
    expect(titles('Upadek 2004')).toEqual(['Downfall']);
    expect(titles('Siec 1976')).toEqual(['Network']);
    expect(titles('tt0074958')).toEqual(['Network']);
    expect(titles('tt0074958 1976')).toEqual(['Network']);
    expect(titles('Network 1975')).toEqual([]);
  });

  it('still finds films with numbers in their titles', () => {
    expect(titles('1917')).toEqual(['1917']);
    expect(titles('1917 2019')).toEqual(['1917']);
    expect(titles('Blade Runner 2049')).toEqual(['Blade Runner 2049']);
    expect(titles('Blad Runner 2049')).toEqual(['Blade Runner 2049']);
    expect(titles('Blade Runner 2049 (2017)')).toEqual(['Blade Runner 2049']);
    expect(titles('Blade Runner 2048')).toEqual([]);
  });
});
