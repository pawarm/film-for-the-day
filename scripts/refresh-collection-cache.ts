/**
 * Fetch the collection's films and people from Wikidata into the local cache
 * (data/cache/), so `npm run build:collection` can build it. Films already cached
 * are kept unless an older LABELS_VERSION fetched them, as the app does with its
 * own cache; `-- --force` fetches everything again for current data.
 * Run: npm run refresh:collection, then npm run build:collection
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FilmCacheRecord, ImportedTitle, PersonCacheRecord } from '../src/engine/types';
import { COLLECTION } from './collection-films';
import { useWikidataFetch } from './wikidata-fetch';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, 'data/cache');

useWikidataFetch('film-for-the-day-collection-refresh/1.0');

function readJson<T>(file: string, fallback: T): T {
  const path = join(cacheDir, file);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback;
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(join(cacheDir, file), JSON.stringify(value, null, 2) + '\n');
}

async function main(): Promise<void> {
  // Imported after the fetch wrapper so every request carries the User-Agent.
  const { buildDatasetInBrowser } = await import('../src/engine/build');
  const { dropStaleLabels, SharedCache } = await import('../src/engine/storage');
  const { LABELS_VERSION } = await import('../src/engine/labelsVersion');

  // Every film in the collection, including ones just added and not built yet.
  const titles: ImportedTitle[] = COLLECTION.map((t, i) => ({
    position: i + 1,
    id: t.id,
    title: t.title,
    original_title: t.title,
    type: 'movie',
    year: t.year,
    source: 'collection',
  }));

  const cache = new SharedCache();
  // Records from an older fetch lack fields added since (credits, genres, links),
  // so they are fetched again rather than kept.
  const fresh = dropStaleLabels(
    readJson<Record<string, FilmCacheRecord>>('films.json', {}),
    readJson<Record<string, PersonCacheRecord>>('people.json', {}),
    LABELS_VERSION
  );
  cache.films = fresh.films;
  cache.people = fresh.people;
  cache.resolve = readJson<Record<string, string>>('resolve.json', {});

  await buildDatasetInBrowser('collection', titles, {
    force: process.argv.includes('--force'),
    cache,
    onProgress: (p) => console.log(p.message),
  });

  mkdirSync(cacheDir, { recursive: true });
  writeJson('films.json', cache.films);
  writeJson('people.json', cache.people);
  writeJson('resolve.json', cache.resolve);
  console.log(`${titles.length} films in data/cache/. Now run: npm run build:collection`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
