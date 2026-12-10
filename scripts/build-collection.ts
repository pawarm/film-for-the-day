import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOneRecord, coverageStats } from '../src/engine/build';
import { parseIsoDateString } from '../src/engine/calendar';
import { LABELS_VERSION } from '../src/engine/labelsVersion';
import type { FilmCacheRecord, ImportedTitle, PersonCacheRecord } from '../src/engine/types';
import { COLLECTION } from './collection-films';
import { isFeatureFilm, isReleasedAtLeastAYearAgo } from './collection-rules';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function lbUri(slug?: string): string | null {
  return slug ? `https://letterboxd.com/film/${slug}/` : null;
}

function readCache<T>(file: string): Record<string, T> {
  const path = join(root, 'data/cache', file);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
}

function main(): void {
  const films = readCache<FilmCacheRecord>('films.json');
  const people = readCache<PersonCacheRecord>('people.json');
  const candidateFilms = readCache<FilmCacheRecord>('candidates/films.json');
  const candidatePeople = { ...readCache<PersonCacheRecord>('candidates/people.json'), ...people };

  const missing = COLLECTION.filter((t) => !films[t.id] && !candidateFilms[t.id]).map((t) => t.id);
  if (missing.length > 0) {
    throw new Error(`Missing from data/cache/films.json: ${missing.join(', ')}`);
  }
  // An older fetch has no cast, genres or links to build from.
  const stale = COLLECTION.filter(
    (t) => ((films[t.id] ?? candidateFilms[t.id]).labels_version ?? 0) < LABELS_VERSION
  ).map((t) => t.id);
  if (stale.length > 0) {
    throw new Error(
      `Fetched before LABELS_VERSION ${LABELS_VERSION}, run npm run refresh:collection: ${stale.join(', ')}`
    );
  }

  const imported: Array<ImportedTitle & { id: string }> = COLLECTION.map((t, i) => ({
    position: i + 1,
    id: t.id,
    title: t.title,
    original_title: t.originalTitle ?? t.title,
    type: 'movie',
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
    runtime_seconds: t.runtimeMinutes * 60,
    letterboxd_uri: lbUri(t.letterboxd),
    source: 'collection',
    resolved_via: 'cache',
  }));

  const looked = new Set<string>();
  const matched = new Set<string>();
  const builtAt = new Date().toISOString().slice(0, 10);
  const buildDate = parseIsoDateString(builtAt);
  const records = imported.map((title, index) => {
    const entry = COLLECTION[index];
    const cached = films[title.id] ?? candidateFilms[title.id];
    const film = entry.ignoreGenres
      ? { ...cached, genres: cached.genres?.filter((g) => !entry.ignoreGenres?.includes(g)) }
      : cached;
    const credits = films[title.id] ? people : candidatePeople;
    const record = buildOneRecord(title, film, credits, looked, matched);
    if (
      film.is_series ||
      !isFeatureFilm(record, entry.runtimeMinutes) ||
      !isReleasedAtLeastAYearAgo(record, buildDate)
    ) {
      throw new Error(`Ineligible collection title: ${title.title} (${title.id})`);
    }
    const ranked = { ...record, collection_rank: index + 1 };
    return entry.polishOnly ? { ...ranked, collection_regions: ['PL'] } : ranked;
  });

  const stats = coverageStats(records);
  stats.people_looked_up = looked.size;
  stats.people_matched = matched.size;
  const dataset = {
    meta: {
      list: 'collection',
      title_count: records.length,
      coverage: stats,
      built_at: builtAt,
    },
    titles: records,
  };

  const source = {
    kind: 'collection',
    file: 'scripts/collection-films.ts',
    resolved: imported.length,
    unresolved: 0,
  };
  const titlesOut = {
    meta: { list: 'collection', title_count: imported.length, imported_at: builtAt, source },
    titles: imported,
  };

  for (const [file, contents] of [
    ['dates.json', dataset],
    ['titles.json', titlesOut],
    ['source.json', source],
  ] as const) {
    writeFileSync(join(root, 'lists/collection', file), JSON.stringify(contents, null, 2) + '\n');
  }
  console.log(`Wrote ${records.length} collection titles (${stats.with_any_date} with dates).`);
}

main();
