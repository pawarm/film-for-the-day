import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildOneRecord, mergeGenres } from '../build';
import type { FilmCacheRecord, ImportedTitle } from '../types';
import { emptyFilmRecord, fetchFilmDetails, genreName, parseTenPointScore } from '../wikidata';

afterEach(() => {
  vi.unstubAllGlobals();
});

const film = (extra: Partial<FilmCacheRecord> = {}): FilmCacheRecord => ({
  ...emptyFilmRecord('tt0319343'),
  label_en: 'Elf',
  ...extra,
});

const title = (extra: Partial<ImportedTitle> = {}): ImportedTitle & { id: string } => ({
  title: 'Elf',
  year: 2003,
  ...extra,
  id: 'tt0319343',
});

describe('Genres and ratings from Wikidata', () => {
  it('names genres the way IMDb does', () => {
    expect(genreName('horror film')).toBe('Horror');
    expect(genreName('science fiction film')).toBe('Science fiction');
    expect(genreName('Christmas film')).toBe('Christmas');
    expect(genreName('film noir')).toBe('Film noir');
    expect(genreName('cyberpunk')).toBe('Cyberpunk');
    expect(genreName('  ')).toBeNull();
    expect(genreName(null)).toBeNull();
  });

  it('reads scores out of 10 only', () => {
    expect(parseTenPointScore('8.7/10')).toBe(8.7);
    expect(parseTenPointScore('8,5/10')).toBe(8.5);
    expect(parseTenPointScore('83%')).toBeNull();
    expect(parseTenPointScore('73/100')).toBeNull();
    expect(parseTenPointScore('11/10')).toBeNull();
  });

  it('keeps every genre once, sorted, and the latest IMDb rating', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              results: {
                bindings: [
                  { imdb: { value: 'tt0319343' }, genreLabel: { value: 'family film' } },
                  { imdb: { value: 'tt0319343' }, genreLabel: { value: 'Christmas film' } },
                  { imdb: { value: 'tt0319343' }, genreLabel: { value: 'Q12345' } },
                  {
                    imdb: { value: 'tt0319343' },
                    score: { value: '6.9/10' },
                    when: { value: '2026-02-01T00:00:00Z' },
                  },
                  {
                    imdb: { value: 'tt0319343' },
                    score: { value: '7.1/10' },
                    when: { value: '2024-05-01T00:00:00Z' },
                  },
                  { imdb: { value: 'tt0319343' }, score: { value: '7.0/10' } },
                  { imdb: { value: 'tt0319343' }, genreLabel: { value: 'family film' } },
                ],
              },
            }),
            { status: 200 }
          )
      )
    );
    const out = { tt0319343: emptyFilmRecord('tt0319343') };
    await fetchFilmDetails(['tt0319343'], out);
    expect(out.tt0319343.genres).toEqual(['Christmas', 'Family']);
    expect(out.tt0319343.imdb_rating).toBe(6.9);
  });

  it('puts the list’s own genres first and drops repeats', () => {
    expect(mergeGenres(['Comedy', 'Family'], ['Christmas', 'family', 'Comedy'])).toEqual([
      'Comedy',
      'Family',
      'Christmas',
    ]);
    expect(mergeGenres(null, undefined)).toEqual([]);
  });

  it('fills genres and rating from Wikidata when the list has none', () => {
    const rec = buildOneRecord(
      title(),
      film({ genres: ['Christmas', 'Comedy'], imdb_rating: 7 }),
      {}
    );
    expect(rec.genres).toEqual(['Christmas', 'Comedy']);
    expect(rec.imdb_rating).toBe(7);
  });

  it('keeps the list’s own rating over Wikidata’s', () => {
    const rec = buildOneRecord(
      title({ imdb_rating: 7.2, genres: ['Comedy'] }),
      film({ genres: ['Christmas'], imdb_rating: 6.9 }),
      {}
    );
    expect(rec.imdb_rating).toBe(7.2);
    expect(rec.genres).toEqual(['Comedy', 'Christmas']);
  });

  it('lets a Wikidata genre match a themed day', () => {
    const calendar = [
      {
        id: 'christmas',
        name: 'Christmas',
        date: '12-25',
        kind: 'holiday',
        keywords: ['christmas'],
      },
    ];
    const without = buildOneRecord(title(), film(), {}, undefined, undefined, {}, {}, calendar);
    const withGenre = buildOneRecord(
      title(),
      film({ genres: ['Christmas'] }),
      {},
      undefined,
      undefined,
      {},
      {},
      calendar
    );
    expect(without.dates.some((d) => d.source === 'calendar')).toBe(false);
    expect(withGenre.dates.some((d) => d.source === 'calendar' && d.date === '12-25')).toBe(true);
  });
});
