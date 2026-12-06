import { afterEach, describe, expect, it, vi } from 'vitest';
import { isDatesBackup, parseContent } from '../adapters';
import { buildDatasetInBrowser } from '../build';
import { SharedCache } from '../storage';
import { isSeriesType, withoutSeries } from '../titleTypes';
import type { FilmCacheRecord } from '../types';
import { fetchFilmData } from '../wikidata';

afterEach(() => {
  vi.unstubAllGlobals();
});

const IMDB_CSV = [
  'Position,Const,Created,Modified,Description,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors',
  '1,tt0133093,,,,The Matrix,The Matrix,,Movie,8.7,136,1999,Action,1,1999-03-31,Lana Wachowski',
  '2,tt0903747,,,,Breaking Bad,Breaking Bad,,TV Series,9.5,49,2008,Drama,1,2008-01-20,',
  '3,tt7366338,,,,Chernobyl,Chernobyl,,TV Mini Series,9.3,330,2019,Drama,1,2019-05-06,',
  '4,tt2301451,,,,Ozymandias,Ozymandias,,TV Episode,10,47,2013,Drama,1,2013-09-15,Rian Johnson',
  '5,tt0185906,,,,A TV Movie,A TV Movie,,TV Movie,7,90,2001,Drama,1,2001-01-01,',
].join('\n');

const emptyFilm = (id: string, extra: Partial<FilmCacheRecord> = {}): FilmCacheRecord => ({
  id,
  label_en: id,
  releases: [{ date: { year: 2000, month: 1, day: 2, iso: '2000-01-02' }, precision: 11 }],
  directors: [],
  writers: [],
  composers: [],
  cast: [],
  subjects: [],
  labels_version: 3,
  ...extra,
});

describe('TV series are left out', () => {
  it('knows which title types are series', () => {
    expect(isSeriesType('tvSeries')).toBe(true);
    expect(isSeriesType('tvMiniSeries')).toBe(true);
    expect(isSeriesType('tvEpisode')).toBe(true);
    expect(isSeriesType('movie')).toBe(false);
    expect(isSeriesType('tvSpecial')).toBe(false);
    expect(isSeriesType(undefined)).toBe(false);
    expect(withoutSeries([{ type: 'movie' }, { type: 'tvSeries' }])).toEqual({
      films: [{ type: 'movie' }],
      skipped: 1,
    });
  });

  it('drops series, miniseries and episodes from an IMDb CSV, keeping TV movies', () => {
    const parsed = parseContent(IMDB_CSV);
    expect(parsed.kind).toBe('imdb_csv');
    expect(parsed.titles.map((t) => t.title)).toEqual(['The Matrix', 'A TV Movie']);
    expect(parsed.skippedSeries).toBe(3);
  });

  it('drops series from a pre-built dates.json', () => {
    const parsed = parseContent(
      JSON.stringify({
        meta: { list: 'x', title_count: 2 },
        titles: [
          { id: 'tt0133093', title: 'The Matrix', type: 'movie', dates: [] },
          { id: 'tt8111088', title: 'The Mandalorian', type: 'tvSeries', dates: [] },
        ],
      })
    );
    expect(parsed.prebuiltDataset?.titles.map((t) => t.id)).toEqual(['tt0133093']);
    expect(parsed.prebuiltDataset?.meta.title_count).toBe(1);
    expect(parsed.skippedSeries).toBe(1);
    expect(
      isDatesBackup(
        JSON.stringify({
          meta: { list: 'x', title_count: 1 },
          titles: [{ id: 'tt0133093', title: 'The Matrix', type: 'movie', dates: [] }],
        })
      )
    ).toBe(true);
    expect(isDatesBackup(IMDB_CSV)).toBe(false);
    expect(isDatesBackup('tt0133093\n')).toBe(false);
    expect(
      isDatesBackup(JSON.stringify({ titles: [{ id: 'tt0133093', title: 'The Matrix' }] }))
    ).toBe(false);
  });

  it('flags a title Wikidata calls a series', async () => {
    const queries: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        queries.push(new URLSearchParams(String(init?.body)).get('query') || '');
        const bindings =
          queries.length === 1
            ? [
                { imdb: { value: 'tt0903747' }, isSeries: { value: 'true' } },
                { imdb: { value: 'tt0133093' }, isSeries: { value: 'false' } },
              ]
            : [];
        return new Response(JSON.stringify({ results: { bindings } }), { status: 200 });
      })
    );
    const films = await fetchFilmData(['tt0903747', 'tt0133093']);
    expect(films.tt0903747.is_series).toBe(true);
    expect(films.tt0133093.is_series).toBeUndefined();
    expect(queries[0]).toContain('wd:Q5398426');
  });

  it('leaves out titles Wikidata calls a series when building, and counts them', async () => {
    const cache = new SharedCache();
    cache.films = {
      tt0133093: emptyFilm('tt0133093'),
      tt0903747: emptyFilm('tt0903747', { is_series: true }),
    };
    const { dataset, resolvedTitles } = await buildDatasetInBrowser(
      'x',
      [
        { id: 'tt0133093', title: 'tt0133093' },
        { id: 'tt0903747', title: 'tt0903747' },
      ],
      { cache, skippedSeries: 2 }
    );
    expect(dataset.titles.map((t) => t.id)).toEqual(['tt0133093']);
    expect(dataset.meta.skipped_series).toBe(3);
    expect(resolvedTitles.map((t) => t.id)).toEqual(['tt0133093']);
  });
});
