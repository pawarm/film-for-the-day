/**
 * Rebuild lists/sample from the local Wikidata cache (data/cache/) plus curated
 * overrides. Run: npx vite-node scripts/build-sample.ts
 *
 * Does not rewrite samples/letterboxd_sample.csv — that file is the ranking
 * union (IMDb, TMDB, Letterboxd, Filmweb), used as an import pool.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOneRecord, coverageStats } from '../src/engine/build';
import { addDays, formatIsoDate } from '../src/engine/calendar';
import { collect, exactMatchIndex } from '../src/engine/pick';
import { STRONG_ROUNDS } from '../src/engine/scoring';
import { SharedCache } from '../src/engine/storage';
import type { FilmCacheRecord, ImportedTitle, PersonCacheRecord } from '../src/engine/types';
import { SAMPLE } from './sample-films';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function lbUri(slug?: string): string | null {
  return slug ? `https://letterboxd.com/film/${slug}/` : null;
}

async function main(): Promise<void> {
  const films = JSON.parse(readFileSync(join(root, 'data/cache/films.json'), 'utf8')) as Record<
    string,
    FilmCacheRecord
  >;
  const people = JSON.parse(readFileSync(join(root, 'data/cache/people.json'), 'utf8')) as Record<
    string,
    PersonCacheRecord
  >;

  const missing = SAMPLE.filter((t) => !films[t.id]).map((t) => t.id);
  if (missing.length > 0) {
    throw new Error(`Missing from data/cache/films.json: ${missing.join(', ')}`);
  }

  const cache = await SharedCache.load();
  cache.films = films;
  cache.people = people;

  const imported: ImportedTitle[] = SAMPLE.map((t, i) => ({
    position: i + 1,
    id: t.id,
    title: t.title,
    original_title: t.title,
    type: t.type || 'movie',
    type_text: null,
    year: t.year,
    end_year: null,
    imdb_rating: null,
    votes: null,
    imdb_release: null,
    genres: [],
    plot: null,
    directors: [],
    cast: [],
    writers: [],
    composers: [],
    runtime_seconds: null,
    letterboxd_uri: lbUri(t.letterboxd),
    source: 'letterboxd_csv',
    resolved_via: 'cache',
  }));

  const looked = new Set<string>();
  const matched = new Set<string>();
  const series = imported.filter((t) => cache.films[t.id!]?.is_series);
  if (series.length > 0) {
    console.log(
      `Leaving out ${series.length} TV series: ${series.map((t) => `${t.title} (${t.id})`).join(', ')}`
    );
  }
  const filmsOnly = imported.filter((t) => !cache.films[t.id!]?.is_series);
  const records = filmsOnly.map((t) =>
    buildOneRecord(
      t as ImportedTitle & { id: string },
      cache.films[t.id!],
      cache.people,
      looked,
      matched
    )
  );

  const stats = coverageStats(records);
  stats.people_looked_up = looked.size;
  stats.people_matched = matched.size;
  const builtAt = new Date().toISOString().slice(0, 10);

  const dataset = {
    meta: {
      list: 'sample',
      title_count: records.length,
      coverage: stats,
      built_at: builtAt,
    },
    titles: records,
  };

  const titlesOut = {
    meta: {
      list: 'sample',
      title_count: filmsOnly.length,
      imported_at: builtAt,
      source: {
        kind: 'letterboxd_csv',
        file: 'samples/letterboxd_sample.csv',
        resolved: filmsOnly.length,
        unresolved: 0,
      },
    },
    titles: filmsOnly,
  };

  writeFileSync(join(root, 'lists/sample/dates.json'), JSON.stringify(dataset, null, 2) + '\n');
  writeFileSync(join(root, 'lists/sample/titles.json'), JSON.stringify(titlesOut, null, 2) + '\n');
  writeFileSync(
    join(root, 'lists/sample/source.json'),
    JSON.stringify(
      {
        kind: 'letterboxd_csv',
        file: 'samples/letterboxd_sample.csv',
        resolved: filmsOnly.length,
        unresolved: 0,
      },
      null,
      2
    ) + '\n'
  );

  const year = 2026;
  const hasExact = exactMatchIndex(records);
  let empty = 0;
  let emptyExact = 0;
  let firstEmpty: string | null = null;
  const kinds: Record<string, number> = {};
  for (const rec of records) {
    for (const d of rec.dates) {
      kinds[d.kind] = (kinds[d.kind] || 0) + 1;
    }
  }
  for (let i = 0; i < 365; i++) {
    const day = addDays({ year, month: 1, day: 1 }, i);
    if (collect(records, day).length === 0) {
      empty++;
      if (!firstEmpty) firstEmpty = formatIsoDate(day);
    }
    if (!hasExact(day)) emptyExact++;
  }

  const xmas = collect(records, { year, month: 12, day: 24 }).map((p) => p.film.title);
  const halloween = collect(records, { year, month: 10, day: 31 }).map((p) => p.film.title);
  const today = collect(records, { year, month: 11, day: 27 });
  const rounds = today.filter((p) =>
    p.reasons.some((r) => r.delta === 0 && typeof r.age === 'number' && STRONG_ROUNDS.has(r.age))
  );

  console.log(`Wrote ${records.length} titles (${stats.with_any_date} with dates).`);
  console.log('Kinds:', kinds);
  console.log(`2026 empty days (incl. ±1): ${empty}  first=${firstEmpty}`);
  console.log(`2026 days with no exact match: ${emptyExact}`);
  console.log('Christmas Eve:', xmas);
  console.log('Halloween:', halloween);
  console.log(
    '27 Nov 2026 lead:',
    today[0]?.film.title,
    today[0]?.reasons[0]?.text,
    'rounds:',
    rounds.map((p) => p.film.title)
  );
}

void main();
