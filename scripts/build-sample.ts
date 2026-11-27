/**
 * Rebuild lists/sample from the local Wikidata cache (data/cache/) plus curated
 * overrides. Run: npx vite-node scripts/build-sample.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOneRecord, coverageStats } from '../src/engine/build';
import {
  addDays,
  collect,
  exactMatchIndex,
  formatIsoDate,
  STRONG_ROUNDS,
} from '../src/engine/pick';
import { SharedCache } from '../src/engine/storage';
import type { FilmCacheRecord, ImportedTitle, PersonCacheRecord } from '../src/engine/types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Demo list: original five, plus titles that hit holidays, round premieres, and story dates. */
const SAMPLE: Array<{
  id: string;
  title: string;
  year: number;
  type?: string;
  letterboxd?: string;
}> = [
  { id: 'tt0133093', title: 'The Matrix', year: 1999, letterboxd: 'the-matrix' },
  { id: 'tt0034583', title: 'Casablanca', year: 1942, letterboxd: 'casablanca' },
  { id: 'tt6751668', title: 'Parasite', year: 2019, letterboxd: 'parasite-2019' },
  { id: 'tt0211915', title: 'Amélie', year: 2001, letterboxd: 'amelie' },
  { id: 'tt0245429', title: 'Spirited Away', year: 2001, letterboxd: 'spirited-away' },
  { id: 'tt0038650', title: "It's a Wonderful Life", year: 1946, letterboxd: 'its-a-wonderful-life' },
  { id: 'tt0319343', title: 'Elf', year: 2003, letterboxd: 'elf' },
  { id: 'tt0170016', title: 'How the Grinch Stole Christmas', year: 2000, letterboxd: 'how-the-grinch-stole-christmas' },
  { id: 'tt1877830', title: 'The Batman', year: 2022, letterboxd: 'the-batman' },
  { id: 'tt0073629', title: 'The Rocky Horror Picture Show', year: 1975, letterboxd: 'the-rocky-horror-picture-show' },
  { id: 'tt1142977', title: 'Frankenweenie', year: 2012, letterboxd: 'frankenweenie' },
  { id: 'tt0074958', title: 'Network', year: 1976, letterboxd: 'network' },
  { id: 'tt0075148', title: 'Rocky', year: 1976, letterboxd: 'rocky' },
  { id: 'tt1392214', title: 'Prisoners', year: 2013, letterboxd: 'prisoners-2013' },
  { id: 'tt8772262', title: 'Midsommar', year: 2019, letterboxd: 'midsommar' },
  { id: 'tt8111088', title: 'The Mandalorian', year: 2019, type: 'tvSeries', letterboxd: 'the-mandalorian' },
  { id: 'tt0138704', title: 'Pi', year: 1998, letterboxd: 'pi' },
  { id: 'tt18412256', title: 'Alien: Romulus', year: 2024, letterboxd: 'alien-romulus' },
  { id: 'tt23289160', title: 'Godzilla Minus One', year: 2023, letterboxd: 'godzilla-minus-one' },
  { id: 'tt0120338', title: 'Titanic', year: 1997, letterboxd: 'titanic-1997' },
  { id: 'tt0120815', title: 'Saving Private Ryan', year: 1998, letterboxd: 'saving-private-ryan' },
  { id: 'tt5013056', title: 'Dunkirk', year: 2017, letterboxd: 'dunkirk-2017' },
  { id: 'tt0112471', title: 'Before Sunrise', year: 1995, letterboxd: 'before-sunrise' },
  { id: 'tt8579674', title: '1917', year: 2019, letterboxd: '1917' },
  { id: 'tt0081505', title: 'The Shining', year: 1980, letterboxd: 'the-shining' },
  { id: 'tt0071562', title: 'The Godfather Part II', year: 1974, letterboxd: 'the-godfather-part-ii' },
  { id: 'tt4686844', title: 'The Death of Stalin', year: 2017, letterboxd: 'the-death-of-stalin' },
];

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
  const records = imported.map((t) =>
    buildOneRecord(t as ImportedTitle & { id: string }, cache.films[t.id!], cache.people, looked, matched)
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
      coverage_people: {
        people_looked_up: looked.size,
        people_matched: matched.size,
      },
    },
    titles: records,
  };

  const titlesOut = {
    meta: {
      list: 'sample',
      title_count: imported.length,
      imported_at: builtAt,
      source: {
        kind: 'letterboxd_csv',
        file: 'samples/letterboxd_sample.csv',
        resolved: imported.length,
        unresolved: 0,
      },
    },
    titles: imported,
  };

  const csvLines = ['Name,Year,Letterboxd URI'];
  for (const t of SAMPLE) {
    const uri = lbUri(t.letterboxd) || '';
    const name = t.title.includes(',') ? `"${t.title}"` : t.title;
    csvLines.push(`${name},${t.year},${uri}`);
  }

  writeFileSync(join(root, 'lists/sample/dates.json'), JSON.stringify(dataset, null, 2) + '\n');
  writeFileSync(join(root, 'lists/sample/titles.json'), JSON.stringify(titlesOut, null, 2) + '\n');
  writeFileSync(
    join(root, 'lists/sample/source.json'),
    JSON.stringify(
      {
        kind: 'letterboxd_csv',
        file: 'samples/letterboxd_sample.csv',
        resolved: SAMPLE.length,
        unresolved: 0,
      },
      null,
      2
    ) + '\n'
  );
  writeFileSync(join(root, 'samples/letterboxd_sample.csv'), csvLines.join('\n') + '\n');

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

  const xmas = collect(records, { year, month: 12, day: 24 }).map((p) => p.title);
  const halloween = collect(records, { year, month: 10, day: 31 }).map((p) => p.title);
  const today = collect(records, { year, month: 11, day: 27 });
  const rounds = today.filter((p) =>
    p.reasons.some((r) => r.delta === 0 && r.age !== null && STRONG_ROUNDS.has(r.age))
  );

  console.log(`Wrote ${records.length} titles (${stats.with_any_date} with dates).`);
  console.log('Kinds:', kinds);
  console.log(`2026 empty days (incl. ±1): ${empty}  first=${firstEmpty}`);
  console.log(`2026 days with no exact match: ${emptyExact}`);
  console.log('Christmas Eve:', xmas);
  console.log('Halloween:', halloween);
  console.log(
    '27 Nov 2026 lead:',
    today[0]?.title,
    today[0]?.reasons[0]?.text,
    'rounds:',
    rounds.map((p) => p.title)
  );
}

void main();
