import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readFilmCharts, readRankingSources } from './collection-rankings';

it('includes chart positions without raw metadata, independently of collection curation', () => {
  const directory = mkdtempSync(join(tmpdir(), 'film-charts-'));
  try {
    for (const source of ['imdb', 'tmdb']) {
      mkdirSync(join(directory, source));
      const row = {
        source,
        imdb_id: 'tt0000001',
        list: 'Example chart',
        fetched_at: '2026-11-29',
        rank: 7,
        title: 'Private metadata',
      };
      writeFileSync(join(directory, source, 'film.json'), JSON.stringify(row));
      writeFileSync(
        join(directory, source, 'other.json'),
        JSON.stringify({ ...row, imdb_id: 'tt0000002', rank: 0 })
      );
    }
    expect(readFilmCharts(directory)).toEqual({
      IMDb: { name: 'Example chart', date: '29 November 2026', ranks: { tt0000001: 7 } },
      TMDB: { name: 'Example chart', date: '29 November 2026', ranks: { tt0000001: 7 } },
    });
    expect(readRankingSources(directory).get('tt0000001')).toEqual(new Set(['imdb']));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
