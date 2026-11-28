/**
 * Re-fetch the sample list's films and people from Wikidata into the local
 * cache (data/cache/), so `npm run build:sample` works from current data.
 * Run: npm run refresh:sample, then npm run build:sample
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FilmCacheRecord, ImportedTitle, PersonCacheRecord } from '../src/engine/types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, 'data/cache');

// Wikidata's query service refuses requests without a descriptive User-Agent.
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init = {}) =>
  realFetch(input, {
    ...init,
    headers: { ...(init.headers as Record<string, string>), 'User-Agent': 'film-for-the-day-sample-refresh/1.0' },
  });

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
  const { SharedCache } = await import('../src/engine/storage');

  const { titles } = JSON.parse(
    readFileSync(join(root, 'lists/sample/titles.json'), 'utf8')
  ) as { titles: ImportedTitle[] };

  const cache = new SharedCache();
  cache.films = readJson<Record<string, FilmCacheRecord>>('films.json', {});
  cache.people = readJson<Record<string, PersonCacheRecord>>('people.json', {});
  cache.resolve = readJson<Record<string, string>>('resolve.json', {});

  await buildDatasetInBrowser('sample', titles, {
    force: true,
    cache,
    onProgress: (p) => console.log(p.message),
  });

  mkdirSync(cacheDir, { recursive: true });
  writeJson('films.json', cache.films);
  writeJson('people.json', cache.people);
  writeJson('resolve.json', cache.resolve);
  console.log(`Refreshed ${titles.length} films in data/cache/. Now run: npm run build:sample`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
