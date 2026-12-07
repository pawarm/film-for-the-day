import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SOURCES = ['imdb', 'letterboxd', 'filmweb'] as const;
type Source = (typeof SOURCES)[number];

export function readRankingSources(directory: string): Map<string, Set<Source>> {
  const byFilm = new Map<string, Set<Source>>();
  for (const source of SOURCES) {
    const input = join(directory, source);
    if (!existsSync(input)) continue;
    for (const file of readdirSync(input)) {
      if (!file.endsWith('.json')) continue;
      const entry = JSON.parse(readFileSync(join(input, file), 'utf8'));
      if (entry.source !== source || !/^tt\d+$/.test(entry.imdb_id ?? '')) continue;
      const sources = byFilm.get(entry.imdb_id) ?? new Set<Source>();
      sources.add(source);
      byFilm.set(entry.imdb_id, sources);
    }
  }
  return byFilm;
}
