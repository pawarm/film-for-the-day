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
  }),
  film({ id: 'tt0074958', title: 'Network', original_title: 'Network' }),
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
});
