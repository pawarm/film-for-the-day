import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fmtDmy, parseIsoDateString } from '../src/engine/calendar';
import type { FilmCharts } from '../src/engine/links';

const SOURCES = ['imdb', 'letterboxd', 'filmweb'] as const;
type Source = (typeof SOURCES)[number];

function* rankingRows(directory: string, source: string) {
  const input = join(directory, source);
  if (!existsSync(input)) return;
  for (const file of readdirSync(input)) {
    if (!file.endsWith('.json')) continue;
    const entry = JSON.parse(readFileSync(join(input, file), 'utf8'));
    if (entry?.source === source && /^tt\d+$/.test(entry.imdb_id ?? '')) yield entry;
  }
}

export function readRankingSources(directory: string): Map<string, Set<Source>> {
  const byFilm = new Map<string, Set<Source>>();
  for (const source of SOURCES) {
    for (const entry of rankingRows(directory, source)) {
      const sources = byFilm.get(entry.imdb_id) ?? new Set<Source>();
      sources.add(source);
      byFilm.set(entry.imdb_id, sources);
    }
  }
  return byFilm;
}

/** Display charts are independent of the sources used to curate the collection. */
export function readFilmCharts(directory: string): FilmCharts {
  const charts: FilmCharts = {};
  for (const label of ['IMDb', 'Letterboxd', 'Filmweb', 'TMDB'] as const) {
    const source = label.toLowerCase();
    for (const { imdb_id, rank, list, fetched_at } of rankingRows(directory, source)) {
      if (!Number.isSafeInteger(rank) || rank < 1 || !list?.trim() || !fetched_at) continue;
      const { day, month, year } = parseIsoDateString(fetched_at);
      const date = fmtDmy(day, month, year);
      charts[label] ??= { name: list, date, ranks: {} };
      const chart = charts[label];
      if (chart.name !== list || chart.date !== date || Object.hasOwn(chart.ranks, imdb_id)) {
        throw new Error(`Expected one snapshot and one rank per film in ${source} (${imdb_id})`);
      }
      chart.ranks[imdb_id] = rank;
    }
  }
  return charts;
}
