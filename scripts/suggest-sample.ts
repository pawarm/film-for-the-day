/**
 * Proposes films to add to the sample, so it has a good reason on as many days
 * as possible. Run: npm run suggest:sample [-- --add 18 --min-links 50 --fill-links 70]
 *
 * 1. Candidates: well-known films on Wikidata (by how many Wikipedias have an
 *    article on them), plus films whose subject or genre is a themed day.
 * 2. Their facts are fetched once into data/cache/candidates/ (only the
 *    director's and top three actors' dates, to go easy on Wikidata).
 * 3. Themed days the sample misses are covered first, then films are added one
 *    at a time, each time the one that fills the most days still empty.
 *
 * Only strong reasons count (see sample-coverage.ts). Nothing is changed: add the picks you want to scripts/sample-films.ts.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FilmCacheRecord, ImportedTitle, PersonCacheRecord, ThemedDay, TitleRecord } from '../src/engine/types';
import { filmCoverage, keyPeople, listCoverage, themedDaysIn } from './sample-coverage';
import type { HomeRegion } from '../src/engine/region';
import { SAMPLE } from './sample-films';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, 'data/cache/candidates');
const YEAR = 2027;
const FILM_BATCH = 40;
const PEOPLE_BATCH = 80;

// Wikidata's query service refuses requests without a descriptive User-Agent,
// and answers 429 with how long to wait when a client asks too much: wait it out.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const withAgent = {
    ...init,
    headers: { ...(init.headers as Record<string, string>), 'User-Agent': 'film-for-the-day-sample-suggest/1.0' },
  };
  for (;;) {
    const resp = await realFetch(input, withAgent);
    if (resp.status !== 429) return resp;
    const wait = Number(resp.headers.get('retry-after') ?? 60);
    console.log(`Wikidata asks to wait ${wait}s…`);
    await new Promise((r) => setTimeout(r, (wait + 2) * 1000));
  }
};

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? Number(process.argv[i + 1]) : NaN;
  return Number.isFinite(v) ? v : fallback;
}

function readJson<T>(file: string, fallback: T): T {
  const path = join(cacheDir, file);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback;
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(join(cacheDir, file), JSON.stringify(value) + '\n');
}

interface Candidate {
  id: string;
  /** Wikipedias with an article on the film: how well known it is. */
  links: number;
}

type Wikidata = typeof import('../src/engine/wikidata');

/**
 * Films for themed days the queries above miss, by IMDb id. They are only used
 * for a themed day they match; the printed title shows whether the id is right.
 */
const EXTRA_CANDIDATES = [
  'tt0817230', // Valentine's Day (2010)
];

/** Feature film, animated film, documentary: one query each keeps every query quick. */
const FILM_CLASSES = ['Q11424', 'Q202866', 'Q93204'];

function candidateRows(rows: Awaited<ReturnType<Wikidata['runSparql']>>): Candidate[] {
  return rows
    .map((row) => ({ id: row.imdb?.value ?? '', links: Number(row.links?.value ?? 0) }))
    .filter((c) => /^tt\d+$/.test(c.id));
}

/** The best-known films: the most Wikipedia articles. Kept lean: no labels, no joins. */
async function wellKnownFilms(wd: Wikidata, minLinks: number): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const cls of FILM_CLASSES) {
    const q = `
SELECT ?imdb ?links WHERE {
  ?item wdt:P31 wd:${cls} ; wikibase:sitelinks ?links .
  FILTER(?links >= ${minLinks})
  ?item wdt:P345 ?imdb .
}
ORDER BY DESC(?links)
LIMIT 700`;
    out.push(...candidateRows(await wd.runSparql(q)));
    await wd.sleep(2000);
  }
  return out;
}

/** Films about, set on, showing or in the genre of a themed day, so every day has a choice. */
async function themedFilms(wd: Wikidata, days: ThemedDay[]): Promise<Candidate[]> {
  const labels = new Set<string>();
  for (const d of days) {
    for (const s of d.subjects ?? []) {
      labels.add(s);
      labels.add(`${s} film`);
    }
  }
  const values = [...labels].map((l) => `"${l.replace(/"/g, '\\"')}"@en`).join(' ');
  const q = `
SELECT DISTINCT ?imdb ?links WHERE {
  VALUES ?label { ${values} }
  ?topic rdfs:label ?label .
  VALUES ?prop { wdt:P921 wdt:P180 wdt:P2408 wdt:P136 wdt:P179 }
  ?item ?prop ?topic ; wdt:P31 wd:Q11424 ; wdt:P345 ?imdb ; wikibase:sitelinks ?links .
  FILTER(?links >= 15)
}
ORDER BY DESC(?links)
LIMIT 400`;
  return candidateRows(await wd.runSparql(q));
}

/** Letterboxd slugs (P6127) for the picks, so they can go straight into sample-films.ts. */
async function letterboxdSlugs(wd: Wikidata, ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const q = `
SELECT ?imdb (SAMPLE(?lb) AS ?slug) WHERE {
  VALUES ?imdb { ${ids.map((id) => `"${id}"`).join(' ')} }
  ?item wdt:P345 ?imdb ; wdt:P6127 ?lb .
}
GROUP BY ?imdb`;
  const out: Record<string, string> = {};
  for (const row of await wd.runSparql(q)) {
    if (row.imdb?.value && row.slug?.value) out[row.imdb.value] = row.slug.value;
  }
  return out;
}

/** The people whose dates can count as strong: fetched for every candidate. */
function keyCredits(film: Partial<FilmCacheRecord>) {
  return [...(film.directors ?? []).slice(0, 2), ...(film.cast ?? []).slice(0, 3)];
}

async function fetchMissing(
  wd: Wikidata,
  candidates: Candidate[],
  films: Record<string, FilmCacheRecord>,
  people: Record<string, PersonCacheRecord>
): Promise<void> {
  const missing = candidates.map((c) => c.id).filter((id) => !films[id]);
  const batches = wd.chunks(missing, FILM_BATCH);
  for (const [i, batch] of batches.entries()) {
    console.log(`Films: batch ${i + 1}/${batches.length}`);
    Object.assign(films, await wd.fetchFilmData(batch));
    writeJson('films.json', films);
    await wd.sleep(900);
  }

  const nconsts = new Set<string>();
  const qids = new Set<string>();
  for (const c of candidates) {
    for (const p of keyCredits(films[c.id] ?? {})) {
      if (p.nconst && !people[p.nconst]) nconsts.add(p.nconst);
      else if (!p.nconst && p.qid && !people[p.qid]) qids.add(p.qid);
    }
  }
  const nBatches = wd.chunks([...nconsts], PEOPLE_BATCH);
  for (const [i, batch] of nBatches.entries()) {
    console.log(`People: batch ${i + 1}/${nBatches.length}`);
    Object.assign(people, await wd.fetchPeople(batch));
    for (const n of batch) people[n] ??= { nconst: n, qid: null, name: null, birth: null, death: null, unmatched: true };
    writeJson('people.json', people);
    await wd.sleep(800);
  }
  const qBatches = wd.chunks([...qids], PEOPLE_BATCH);
  for (const [i, batch] of qBatches.entries()) {
    console.log(`People by Q-id: batch ${i + 1}/${qBatches.length}`);
    Object.assign(people, await wd.fetchPeopleByQid(batch));
    for (const q of batch) people[q] ??= { qid: q, nconst: null, name: null, birth: null, death: null, unmatched: true };
    writeJson('people.json', people);
    await wd.sleep(800);
  }
}

async function main(): Promise<void> {
  const add = arg('add', 18);
  const minLinks = arg('min-links', 50);
  // Filling empty days takes only films most people know; a themed day takes the best-known fit.
  const fillLinks = arg('fill-links', 70);
  const region: HomeRegion = 'PL';

  // Imported after the fetch wrapper so every request carries the User-Agent.
  const wd = await import('../src/engine/wikidata');
  const { buildOneRecord } = await import('../src/engine/build');
  const { loadDefaultCalendar } = await import('../src/engine/themed');

  const calendar = loadDefaultCalendar();
  const inSample = new Set(SAMPLE.map((s) => s.id));

  let candidates = readJson<Candidate[] | null>('pool.json', null);
  if (!candidates) {
    console.log('Asking Wikidata for well-known films…');
    const known = await wellKnownFilms(wd, minLinks);
    await wd.sleep(2000);
    console.log('Asking Wikidata for films tied to themed days…');
    const themed = await themedFilms(wd, calendar);
    const byId = new Map<string, Candidate>();
    for (const c of [...known, ...themed]) {
      if ((byId.get(c.id)?.links ?? -1) < c.links) byId.set(c.id, c);
    }
    candidates = [...byId.values()];
    writeJson('pool.json', candidates);
  }
  for (const id of EXTRA_CANDIDATES) if (!candidates.some((c) => c.id === id)) candidates.push({ id, links: 0 });
  candidates = candidates.filter((c) => !inSample.has(c.id));
  console.log(`${candidates.length} candidates.`);

  const films = readJson<Record<string, FilmCacheRecord>>('films.json', {});
  const people = readJson<Record<string, PersonCacheRecord>>('people.json', {});
  await fetchMissing(wd, candidates, films, people);
  candidates = candidates.filter((c) => films[c.id] && !films[c.id].is_series);

  const themedOn = themedDaysIn(YEAR, region);

  // The title and year come from Wikidata when the build sees the id as the title.
  const toTitle = (c: Candidate): ImportedTitle & { id: string } => ({
    position: 1,
    id: c.id,
    title: c.id,
    original_title: c.id,
    type: 'movie',
    source: 'suggest',
  });

  // The sample as it is, with every person's dates it holds.
  const sampleData = JSON.parse(readFileSync(join(root, 'lists/sample/dates.json'), 'utf8')) as { titles: TitleRecord[] };
  const { strong: covered, themed: themedCovered } = listCoverage(sampleData.titles, YEAR, region);
  const before = covered.size;

  const scored = candidates.map((c) => {
    const film = films[c.id];
    const rec = buildOneRecord(toTitle(c), film, people);
    // The built record names its directors and cast as the card does, in Wikidata's order.
    return { c, rec, ...filmCoverage(rec, keyPeople(rec.directors ?? [], rec.cast ?? []), YEAR, region, themedOn) };
  });

  const picks: Array<{ entry: (typeof scored)[number]; gained: number; why: string }> = [];
  const take = (entry: (typeof scored)[number], why: string) => {
    const gained = [...entry.strong].filter((d) => !covered.has(d)).length;
    entry.strong.forEach((d) => covered.add(d));
    entry.themed.forEach((d) => themedCovered.add(d));
    picks.push({ entry, gained, why });
  };
  const newDays = (e: (typeof scored)[number]) => [...e.strong].filter((d) => !covered.has(d)).length;
  const byValue = (a: (typeof scored)[number], b: (typeof scored)[number]) =>
    newDays(b) - newDays(a) || b.c.links - a.c.links;

  const byFame = (a: (typeof scored)[number], b: (typeof scored)[number]) =>
    b.c.links - a.c.links || newDays(b) - newDays(a);

  // Themed days first, in calendar order, each with the best-known film for it.
  for (const [iso, day] of [...themedOn.entries()].sort()) {
    if (themedCovered.has(iso) || picks.length >= add) continue;
    const options = scored.filter((e) => e.themed.has(iso) && !picks.some((p) => p.entry === e)).sort(byFame);
    if (options[0]) take(options[0], `${day.name}`);
  }
  // Then, among well-known films, whatever fills the most empty days.
  while (picks.length < add) {
    const best = scored
      .filter((e) => e.c.links >= fillLinks && !picks.some((p) => p.entry === e))
      .sort(byValue)[0];
    if (!best || newDays(best) === 0) break;
    take(best, 'fills empty days');
  }

  console.log(`\nStrong days in ${YEAR} (${region} home): ${before} now, ${covered.size} with ${picks.length} more films.\n`);
  for (const { entry, gained, why } of picks) {
    const { c } = entry;
    const { title, year } = entry.rec;
    console.log(`+${String(gained).padStart(3)}  ${title} (${year ?? '?'})  ${c.id}  ${c.links ? `${c.links} wikis` : 'hand-picked'}  — ${why}`);
  }
  const missingThemed = [...themedOn.entries()].filter(([iso]) => !themedCovered.has(iso)).map(([, d]) => d.name);
  console.log(`\nThemed days still without a film: ${missingThemed.length ? missingThemed.join(', ') : 'none'}`);
  console.log('\nFor scripts/sample-films.ts:');
  const slugs = await letterboxdSlugs(wd, picks.map((p) => p.entry.c.id));
  for (const { entry } of picks) {
    const { c, rec } = entry;
    const lb = slugs[c.id] ? `, letterboxd: '${slugs[c.id]}'` : '';
    console.log(`  { id: '${c.id}', title: ${JSON.stringify(rec.title)}, year: ${rec.year}${lb} },`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
