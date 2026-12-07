import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  FilmCacheRecord,
  ImportedTitle,
  PersonCacheRecord,
  ThemedDay,
  TitleRecord,
} from '../src/engine/types';
import { filmCoverage, reasonStrength, scheduledYear, themedDaysIn } from './collection-coverage';
import { formatIsoDate, todayCalDate } from '../src/engine/calendar';
import { collectionFilmsInRegion, HOME_REGION_OPTIONS } from '../src/engine/region';
import { createSchedule } from '../src/engine/schedule';
import { hasDayOccasion } from '../src/engine/scoring';
import { readRankingSources } from './collection-rankings';
import { isFeatureFilm, isReleasedAtLeastAYearAgo } from './collection-rules';
import { COLLECTION } from './collection-films';
import { useWikidataFetch } from './wikidata-fetch';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, 'data/cache/candidates');
const FILM_BATCH = 40;
const PEOPLE_BATCH = 80;

useWikidataFetch('film-for-the-day-collection-suggest/1.0');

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

/** Film and animated film classes for the discovery pool. */
const FILM_CLASSES = ['Q11424', 'Q202866'];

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

/** Letterboxd slugs (P6127) for the picks, so they can go straight into collection-films.ts. */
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
    for (const n of batch)
      people[n] ??= { nconst: n, qid: null, name: null, birth: null, death: null, unmatched: true };
    writeJson('people.json', people);
    await wd.sleep(800);
  }
  const qBatches = wd.chunks([...qids], PEOPLE_BATCH);
  for (const [i, batch] of qBatches.entries()) {
    console.log(`People by Q-id: batch ${i + 1}/${qBatches.length}`);
    Object.assign(people, await wd.fetchPeopleByQid(batch));
    for (const q of batch)
      people[q] ??= { qid: q, nconst: null, name: null, birth: null, death: null, unmatched: true };
    writeJson('people.json', people);
    await wd.sleep(800);
  }
}

async function candidateRuntimes(wd: Wikidata, qids: string[]): Promise<Record<string, number>> {
  const runtimes = readJson<Record<string, number>>('runtimes.json', {});
  const missing = [...new Set(qids)].filter(
    (qid) => /^Q\d+$/.test(qid) && runtimes[qid] === undefined
  );
  for (const batch of wd.chunks(missing, FILM_BATCH)) {
    const rows = await wd.runSparql(`SELECT ?film (MAX(?minutes) AS ?runtime) WHERE {
      VALUES ?film { ${batch.map((qid) => `wd:${qid}`).join(' ')} }
      FILTER NOT EXISTS {
        VALUES ?excluded { wd:Q24862 wd:Q93204 wd:Q430525 wd:Q7889 }
        ?film wdt:P31|wdt:P136 ?excluded .
      }
      ?film p:P2047/psv:P2047 ?quantity .
      ?quantity wikibase:quantityAmount ?minutes ; wikibase:quantityUnit wd:Q7727 .
    } GROUP BY ?film`);
    for (const qid of batch) runtimes[qid] = 0;
    for (const row of rows) {
      const qid = row.film?.value.split('/').pop();
      if (qid) runtimes[qid] = Number(row.runtime?.value ?? 0);
    }
    writeJson('runtimes.json', runtimes);
    await wd.sleep(900);
  }
  return runtimes;
}

async function main(): Promise<void> {
  const add = arg('add', 18);
  const minLinks = arg('min-links', 50);
  // Filling empty days takes only films most people know; a themed day takes the best-known fit.
  const fillLinks = arg('fill-links', 70);
  const today = todayCalDate();
  const year = arg('year', today.year + 1);
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new Error('Provide a four-digit year with --year.');
  }
  const collectionData = JSON.parse(
    readFileSync(join(root, 'lists/collection/dates.json'), 'utf8')
  ) as {
    titles: TitleRecord[];
  };
  const homes = HOME_REGION_OPTIONS.map(({ id }) => {
    const themed = themedDaysIn(year, id);
    const days = scheduledYear(
      createSchedule(collectionFilmsInRegion(collectionData.titles, id), id),
      year
    );
    const weak = new Set(
      days
        .filter(({ pick }) => !pick || reasonStrength(pick) !== 'strong')
        .map(({ date }) => formatIsoDate(date))
    );
    const missingThemes = new Set(
      days
        .filter(
          ({ date, pick }) =>
            themed.has(formatIsoDate(date)) && (!pick || !hasDayOccasion(pick.reasons))
        )
        .map(({ date }) => formatIsoDate(date))
    );
    console.log(
      `${id} ${year}: ${weak.size} days without a strong lead, ${missingThemes.size} themed days without an occasion.`
    );
    return { id, themed, weak, missingThemes };
  });

  if (add <= 0 || homes.every(({ weak, missingThemes }) => !weak.size && !missingThemes.size))
    return;

  const rankings = readRankingSources(join(root, 'data/rankings'));

  // Imported after the fetch wrapper so every request carries the User-Agent.
  const wd = await import('../src/engine/wikidata');
  const { buildOneRecord } = await import('../src/engine/build');
  const { loadDefaultCalendar } = await import('../src/engine/themed');

  const calendar = loadDefaultCalendar();
  const inCollection = new Set(COLLECTION.map((s) => s.id));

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
  const knownIds = new Set(candidates.map((candidate) => candidate.id));
  for (const id of rankings.keys()) {
    if (!knownIds.has(id)) candidates.push({ id, links: 0 });
  }
  candidates = candidates.filter((c) => !inCollection.has(c.id));
  console.log(`${candidates.length} candidates.`);

  const films = readJson<Record<string, FilmCacheRecord>>('films.json', {});
  const people = readJson<Record<string, PersonCacheRecord>>('people.json', {});
  await fetchMissing(wd, candidates, films, people);
  candidates = candidates.filter((c) => films[c.id] && !films[c.id].is_series);

  // The title and year come from Wikidata when the build sees the id as the title.
  const toTitle = (c: Candidate): ImportedTitle & { id: string } => ({
    position: 1,
    id: c.id,
    title: c.id,
    original_title: c.id,
    type: 'movie',
    source: 'suggest',
  });

  const runtimes = await candidateRuntimes(
    wd,
    candidates.map(({ id }) => films[id].qid).filter((qid): qid is string => !!qid)
  );
  const scored = candidates.flatMap((c) => {
    const film = films[c.id];
    const rec = buildOneRecord(toTitle(c), film, people);
    const runtimeMinutes = runtimes[film.qid ?? ''] ?? 0;
    if (!isFeatureFilm(rec, runtimeMinutes) || !isReleasedAtLeastAYearAgo(rec, today)) return [];
    const sources = rankings.get(c.id);
    const polishOnly = sources?.size === 1 && sources.has('filmweb');
    const coverage = homes
      .filter(({ id }) => !polishOnly || id === 'PL')
      .map((home) => ({
        home,
        ...filmCoverage(rec, year, home.id, home.themed),
      }));
    return [{ c, rec, runtimeMinutes, polishOnly, coverage, rankingCount: sources?.size ?? 0 }];
  });

  const picks: typeof scored = [];
  while (picks.length < add) {
    const [best] = scored
      .filter((entry) => !picks.includes(entry))
      .map((entry) => ({
        entry,
        strong: entry.coverage.reduce(
          (count, { home, strong }) =>
            count + [...strong].filter((date) => home.weak.has(date)).length,
          0
        ),
        themed: entry.coverage.reduce(
          (count, { home, themed }) =>
            count + [...themed].filter((date) => home.missingThemes.has(date)).length,
          0
        ),
      }))
      .filter(
        ({ entry, strong, themed }) =>
          themed || (strong && (entry.rankingCount || entry.c.links >= fillLinks))
      )
      .sort(
        (a, b) =>
          b.strong - a.strong ||
          b.themed - a.themed ||
          b.entry.rankingCount - a.entry.rankingCount ||
          (b.entry.rec.imdb_rating ?? 0) - (a.entry.rec.imdb_rating ?? 0) ||
          b.entry.c.links - a.entry.c.links ||
          a.entry.c.id.localeCompare(b.entry.c.id)
      );
    if (!best) break;
    const { entry, strong, themed } = best;
    for (const coverage of entry.coverage) {
      for (const date of coverage.strong) coverage.home.weak.delete(date);
      for (const date of coverage.themed) coverage.home.missingThemes.delete(date);
    }
    console.log(
      `${entry.rec.title} (${entry.rec.year}) ${entry.c.id}, ${strong} strong and ${themed} themed gaps across homes`
    );
    picks.push(entry);
  }

  if (!picks.length) return;
  console.log('\nFor scripts/collection-films.ts:');
  const slugs = await letterboxdSlugs(
    wd,
    picks.map(({ c }) => c.id)
  );
  for (const { c, rec, runtimeMinutes, polishOnly } of picks) {
    const lb = slugs[c.id] ? `, letterboxd: ${JSON.stringify(slugs[c.id])}` : '';
    const homes = polishOnly ? ', polishOnly: true' : '';
    console.log(
      `  { id: '${c.id}', title: ${JSON.stringify(rec.title)}, year: ${rec.year}, runtimeMinutes: ${runtimeMinutes}${lb}${homes} },`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
