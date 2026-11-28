import type {
  FilmCacheRecord,
  ParsedIsoDate,
  PersonCacheRecord,
  PersonCredit,
} from './types';
import { LABELS_VERSION } from './labelsVersion';

export { LABELS_VERSION };

const SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';

export function chunks<T>(seq: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < seq.length; i += n) {
    out.push(seq.slice(i, i + n));
  }
  return out;
}

function quoted(ids: string[]): string {
  return ids.map((i) => `"${i.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(' ');
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

type SparqlBinding = Record<string, { value: string; type?: string } | undefined>;

/**
 * How long to wait before retrying a failed query. List builds back off
 * slowly to go easy on Wikidata; a single film someone is waiting to see
 * (`quick`) retries sooner, which matters for the brief 502s Wikidata gives.
 */
function retryDelayMs(attempt: number, quick: boolean): number {
  return quick
    ? (0.5 + attempt * 0.75 + Math.random() * 0.25) * 1000
    : (2 + attempt * 2.5 + Math.random()) * 1000;
}

/** Per call: whether someone is waiting on screen for this one film. */
export interface FetchOptions {
  signal?: AbortSignal;
  quick?: boolean;
}

async function runSparql(
  query: string,
  retries = 4,
  signal?: AbortSignal,
  quick = false
): Promise<SparqlBinding[]> {
  let lastErr = '';
  const body = new URLSearchParams({ query, format: 'json' }).toString();

  for (let attempt = 0; attempt < retries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      const resp = await fetch(SPARQL_ENDPOINT, {
        method: 'POST',
        headers: {
          Accept: 'application/sparql-results+json',
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
        body,
        signal,
      });
      if (resp.ok) {
        const json = await resp.json();
        return (json?.results?.bindings as SparqlBinding[]) || [];
      }
      const txt = await resp.text().catch(() => '');
      lastErr = `HTTP ${resp.status}: ${txt.slice(0, 200)}`;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      lastErr = String(err);
    }
    if (attempt + 1 < retries) await sleep(retryDelayMs(attempt, quick), signal);
  }
  throw new Error(`Wikidata SPARQL failed: ${lastErr}`);
}

function val(row: SparqlBinding, key: string): string | null {
  const v = row[key];
  return v ? v.value : null;
}

/**
 * Label languages, in order. Wikidata keeps a name that is the same in every
 * language under "mul" and often drops the matching "en" label, so "mul" must
 * come before the Polish fallback.
 */
const LABEL_LANGUAGES = 'en,mul,pl';


/** Wikidata classes for TV series, miniseries, episodes and web series. */
const SERIES_CLASSES = 'wd:Q5398426 wd:Q1259759 wd:Q21191270 wd:Q526877';

const BARE_QID_RE = /^Q\d+$/;

/** A label-service value, or null when the service only had the bare Q-id to give. */
export function labelVal(row: SparqlBinding, key: string): string | null {
  const v = val(row, key);
  return v && !BARE_QID_RE.test(v) ? v : null;
}

export function parseDt(iso: string | null): ParsedIsoDate | null {
  if (!iso) return null;
  let s = iso.replace('T00:00:00Z', '').replace('T00:00:00+00:00', '');
  if (s.includes('T')) {
    s = s.split('T')[0];
  }
  const bce = s.startsWith('-');
  const parts = (bce ? s.slice(1) : s).split('-');
  if (parts.length < 1 || !parts[0]) return null;
  const rawYear = Number(parts[0]);
  if (!Number.isInteger(rawYear)) return null;
  const year = bce ? -rawYear : rawYear;
  const month = parts.length > 1 && parts[1] ? Number(parts[1]) : null;
  const day = parts.length > 2 && parts[2] ? Number(parts[2]) : null;
  if (month !== null && (!Number.isInteger(month) || month <= 0)) {
    return { year, month: null, day: null, iso };
  }
  if (day !== null && (!Number.isInteger(day) || day <= 0)) {
    return { year, month, day: null, iso };
  }
  return {
    year,
    month: month || null,
    day: month && day ? day : null,
    iso,
  };
}

function qidFromUri(uri: string | null): string | null {
  if (!uri) return null;
  const idx = uri.lastIndexOf('/');
  return idx >= 0 ? uri.slice(idx + 1) : uri;
}

function applyPrecision(
  dt: ParsedIsoDate | null,
  prec: string | number | null
): ParsedIsoDate | null {
  if (!dt || prec === null || prec === undefined) return dt;
  const p = Math.trunc(Number(prec));
  if (Number.isNaN(p)) return dt;
  const copy = { ...dt };
  if (p <= 9) {
    copy.month = null;
    copy.day = null;
  } else if (p === 10) {
    copy.day = null;
  }
  return copy;
}

export interface ResolvedCandidate {
  id: string;
  qid: string | null;
  label: string;
  year: number | null;
}

export async function resolveTitleYear(
  title: string,
  year: number | null | undefined,
  signal?: AbortSignal
): Promise<ResolvedCandidate[]> {
  const clean = (title || '').trim();
  if (!clean) return [];
  const escaped = clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const yearFilter = year ? `FILTER(?year = ${Math.trunc(year)})` : '';

  const queries: string[] = [
    `
SELECT DISTINCT ?item ?imdb ?itemLabel ?year WHERE {
  SERVICE wikibase:mwapi {
    bd:serviceParam wikibase:api "EntitySearch" .
    bd:serviceParam wikibase:endpoint "www.wikidata.org" .
    bd:serviceParam mwapi:search "${escaped}" .
    bd:serviceParam mwapi:language "en" .
    ?item wikibase:apiOutputItem mwapi:item .
  }
  ?item wdt:P345 ?imdb .
  FILTER(STRSTARTS(?imdb, "tt"))
  OPTIONAL { ?item wdt:P577 ?d . BIND(YEAR(?d) AS ?year) }
  ${yearFilter}
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGUAGES}". }
}
LIMIT 20
`,
  ];

  for (const lang of ['en', 'pl', 'mul', 'fr', 'ja']) {
    queries.push(`
SELECT DISTINCT ?item ?imdb ?itemLabel ?year WHERE {
  { ?item rdfs:label "${escaped}"@${lang} }
  UNION { ?item skos:altLabel "${escaped}"@${lang} }
  ?item wdt:P345 ?imdb .
  FILTER(STRSTARTS(?imdb, "tt"))
  OPTIONAL { ?item wdt:P577 ?d . BIND(YEAR(?d) AS ?year) }
  ${yearFilter}
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGUAGES}". }
}
LIMIT 20
`);
  }

  let rows: SparqlBinding[] = [];
  for (const q of queries) {
    try {
      rows = await runSparql(q, 3, signal);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      rows = [];
    }
    if (rows.length > 0) break;
    await sleep(400, signal);
  }

  const out: ResolvedCandidate[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const tt = val(row, 'imdb');
    if (!tt || seen.has(tt)) continue;
    seen.add(tt);
    const y = val(row, 'year');
    out.push({
      id: tt,
      qid: qidFromUri(val(row, 'item')),
      label: labelVal(row, 'itemLabel') || clean,
      year: y ? Math.trunc(Number(y)) : null,
    });
  }

  if (year) {
    const exact = out.filter((c) => c.year === Math.trunc(year));
    if (exact.length > 0) return exact;
  }
  return out;
}

/**
 * Credits with a stated order first, in that order. The rest, which is most cast,
 * go best known first, then by name, so the same film always gives the same cast.
 */
function byCreditOrder(
  credits: PersonCredit[],
  prominence: Map<string, number> = new Map()
): PersonCredit[] {
  const known = (c: PersonCredit) => (c.qid ? prominence.get(c.qid) ?? 0 : 0);
  return [...credits].sort((a, b) => {
    const aNull = a.order === null || a.order === undefined ? 1 : 0;
    const bNull = b.order === null || b.order === undefined ? 1 : 0;
    if (aNull !== bNull) return aNull - bNull;
    if (!aNull) return (a.order || 0) - (b.order || 0);
    return known(b) - known(a) || (a.name || '').localeCompare(b.name || '');
  });
}

/** A film record with nothing fetched yet; the three parts below fill it in. */
export function emptyFilmRecord(tt: string): FilmCacheRecord {
  return {
    id: tt,
    qid: null,
    label_pl: null,
    label_en: null,
    releases: [],
    directors: [],
    writers: [],
    composers: [],
    cast: [],
    subjects: [],
    credits_enriched: false,
    labels_version: LABELS_VERSION,
  };
}

type FilmRecords = Record<string, FilmCacheRecord>;

/**
 * Labels, series check and premieres. Each of the three parts fills its own
 * fields of `out`, so they can run one after another or side by side.
 */
export async function fetchFilmCore(
  ttids: string[],
  out: FilmRecords,
  { signal, quick = false }: FetchOptions = {}
): Promise<void> {
  const q1 = `
SELECT ?imdb ?item ?itemLabelEn ?itemLabelPl ?itemLabelMul ?isSeries ?pubDate ?prec ?place ?placeLabel ?placeCountry ?placeCountryLabel
WHERE {
  VALUES ?imdb { ${quoted(ttids)} }
  ?item wdt:P345 ?imdb .
  OPTIONAL { ?item rdfs:label ?itemLabelEn FILTER(LANG(?itemLabelEn)="en") }
  OPTIONAL { ?item rdfs:label ?itemLabelPl FILTER(LANG(?itemLabelPl)="pl") }
  OPTIONAL { ?item rdfs:label ?itemLabelMul FILTER(LANG(?itemLabelMul)="mul") }
  BIND(EXISTS { ?item wdt:P31/wdt:P279* ?seriesClass . VALUES ?seriesClass { ${SERIES_CLASSES} } } AS ?isSeries)
  OPTIONAL {
    ?item p:P577 ?stmt .
    ?stmt ps:P577 ?pubDate .
    OPTIONAL { ?stmt psv:P577 / wikibase:timePrecision ?prec }
    OPTIONAL {
      ?stmt pq:P291 ?place .
      OPTIONAL { ?place wdt:P17 ?placeCountry }
    }
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGUAGES}". }
}
`;

  for (const row of await runSparql(q1, 4, signal, quick)) {
    const imdb = val(row, 'imdb');
    if (!imdb || !out[imdb]) continue;
    const rec = out[imdb];
    rec.qid = qidFromUri(val(row, 'item'));
    // No English label usually means the English title lives under "mul".
    rec.label_en = rec.label_en || val(row, 'itemLabelEn') || val(row, 'itemLabelMul');
    if (val(row, 'isSeries') === 'true') rec.is_series = true;
    rec.label_pl = rec.label_pl || val(row, 'itemLabelPl');
    const dt = parseDt(val(row, 'pubDate'));
    if (dt) {
      const prec = val(row, 'prec');
      rec.releases.push({
        date: dt,
        precision: prec ? Math.trunc(Number(prec)) : null,
        place: labelVal(row, 'placeLabel'),
        place_qid: qidFromUri(val(row, 'place')),
        country: labelVal(row, 'placeCountryLabel'),
        country_qid: qidFromUri(val(row, 'placeCountry')),
      });
    }
  }

  for (const rec of Object.values(out)) {
    const seenRel = new Set<string>();
    rec.releases = rec.releases.filter((r) => {
      const k = `${r.date?.iso ?? ''}|${r.place_qid ?? ''}|${r.precision ?? ''}`;
      if (seenRel.has(k)) return false;
      seenRel.add(k);
      return true;
    });
  }
}

/** Director, writer, composer and cast, in billing order. */
export async function fetchFilmCredits(
  ttids: string[],
  out: FilmRecords,
  { signal, quick = false }: FetchOptions = {}
): Promise<void> {
  const q2 = `
SELECT ?imdb ?rel ?person ?personLabel ?nimdb ?ord ?links
WHERE {
  VALUES ?imdb { ${quoted(ttids)} }
  ?item wdt:P345 ?imdb .
  {
    ?item p:P57 ?st . BIND("director" AS ?rel) .
    ?st ps:P57 ?person . OPTIONAL { ?st pq:P1545 ?ord }
  } UNION {
    ?item p:P58 ?st . BIND("writer" AS ?rel) .
    ?st ps:P58 ?person . OPTIONAL { ?st pq:P1545 ?ord }
  } UNION {
    ?item p:P86 ?st . BIND("composer" AS ?rel) .
    ?st ps:P86 ?person . OPTIONAL { ?st pq:P1545 ?ord }
  } UNION {
    ?item p:P161 ?st . BIND("cast" AS ?rel) .
    ?st ps:P161 ?person . OPTIONAL { ?st pq:P1545 ?ord }
  } UNION {
    ?item p:P725 ?st . BIND("voice" AS ?rel) .
    ?st ps:P725 ?person . OPTIONAL { ?st pq:P1545 ?ord }
  }
  OPTIONAL { ?person wdt:P345 ?nimdb }
  OPTIONAL { ?person wikibase:sitelinks ?links }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGUAGES}". }
}
`;

  // How many Wikipedias have an article on each person: a stable stand-in for
  // billing order, which Wikidata rarely records for cast.
  const prominence = new Map<string, number>();

  const bucketMap: Record<
    string,
    'directors' | 'writers' | 'composers' | 'cast'
  > = {
    director: 'directors',
    writer: 'writers',
    composer: 'composers',
    cast: 'cast',
  };
  // Voice actors (P725) are the cast of an animated film. They are kept apart
  // and placed after the on-screen cast (P161), so live-action films still lead
  // with the people seen on screen.
  const voices: Record<string, PersonCredit[]> = {};

  for (const row of await runSparql(q2, 4, signal, quick)) {
    const imdb = val(row, 'imdb');
    const rel = val(row, 'rel');
    if (!imdb || !rel || !out[imdb]) continue;
    const key = rel === 'voice' ? 'voice' : bucketMap[rel];
    if (!key) continue;
    const ordRaw = val(row, 'ord');
    let order: number | null = null;
    if (ordRaw) {
      const parsed = Number(String(ordRaw).split(/\s+/)[0]);
      if (Number.isInteger(parsed)) order = parsed;
    }
    const qid = qidFromUri(val(row, 'person'));
    const links = Number(val(row, 'links'));
    if (qid && Number.isFinite(links)) prominence.set(qid, links);
    const credit: PersonCredit = {
      qid,
      name: labelVal(row, 'personLabel'),
      nconst: val(row, 'nimdb'),
      order,
    };
    if (key === 'voice') {
      (voices[imdb] ??= []).push({ ...credit, voice: true });
    } else {
      out[imdb][key].push(credit);
    }
    out[imdb].credits_enriched = true;
  }

  for (const rec of Object.values(out)) {
    for (const field of ['directors', 'writers', 'composers', 'cast'] as const) {
      const items: PersonCredit[] =
        field === 'cast'
          ? [
              ...byCreditOrder(rec.cast, prominence),
              ...byCreditOrder(voices[rec.id] || [], prominence),
            ]
          : byCreditOrder(rec[field], prominence);
      const seenP = new Set<string>();
      const uniq: PersonCredit[] = [];
      for (const d of items) {
        const k = d.qid || d.nconst || d.name || '';
        if (!k || seenP.has(k)) continue;
        seenP.add(k);
        uniq.push(d);
      }
      rec[field] = field === 'cast' ? uniq.slice(0, 8) : uniq;
    }
  }
}

/** Subjects, events and periods the film is about, with their dates. */
export async function fetchFilmSubjects(
  ttids: string[],
  out: FilmRecords,
  { signal, quick = false }: FetchOptions = {}
): Promise<void> {
  const q3 = `
SELECT ?imdb ?rel ?thing ?thingLabel ?point ?pointPrec ?start ?startPrec ?end ?endPrec ?dayInYear ?dayInYearLabel
WHERE {
  VALUES ?imdb { ${quoted(ttids)} }
  ?item wdt:P345 ?imdb .
  VALUES ?rel { wdt:P921 wdt:P180 wdt:P793 wdt:P2408 wdt:P1080 }
  ?item ?rel ?thing .
  OPTIONAL { ?thing wdt:P585 ?point . OPTIONAL { ?thing p:P585 / psv:P585 / wikibase:timePrecision ?pointPrec } }
  OPTIONAL { ?thing wdt:P580 ?start . OPTIONAL { ?thing p:P580 / psv:P580 / wikibase:timePrecision ?startPrec } }
  OPTIONAL { ?thing wdt:P582 ?end . OPTIONAL { ?thing p:P582 / psv:P582 / wikibase:timePrecision ?endPrec } }
  OPTIONAL { ?thing wdt:P837 ?dayInYear }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGUAGES}". }
}
`;

  const relMap: Record<string, string> = {
    'http://www.wikidata.org/prop/direct/P921': 'main_subject',
    'http://www.wikidata.org/prop/direct/P180': 'depicts',
    'http://www.wikidata.org/prop/direct/P793': 'significant_event',
    'http://www.wikidata.org/prop/direct/P2408': 'set_in_period',
    'http://www.wikidata.org/prop/direct/P1080': 'narrative_universe',
  };

  for (const row of await runSparql(q3, 4, signal, quick)) {
    const imdb = val(row, 'imdb');
    if (!imdb || !out[imdb]) continue;
    const relUri = val(row, 'rel') || '';
    const point = applyPrecision(parseDt(val(row, 'point')), val(row, 'pointPrec'));
    const start = applyPrecision(parseDt(val(row, 'start')), val(row, 'startPrec'));
    const end = applyPrecision(parseDt(val(row, 'end')), val(row, 'endPrec'));
    out[imdb].subjects.push({
      rel: relMap[relUri] || relUri,
      qid: qidFromUri(val(row, 'thing')),
      label: labelVal(row, 'thingLabel'),
      point,
      start,
      end,
      day_in_year_qid: qidFromUri(val(row, 'dayInYear')),
      day_in_year: labelVal(row, 'dayInYearLabel'),
    });
  }

  for (const rec of Object.values(out)) {
    const seenSubj = new Set<string>();
    rec.subjects = rec.subjects.filter((s) => {
      const k = `${s.rel}|${s.qid ?? ''}|${s.point ? JSON.stringify(s.point) : ''}`;
      if (seenSubj.has(k)) return false;
      seenSubj.add(k);
      return true;
    });
  }
}

export async function fetchFilmData(
  ttids: string[],
  signal?: AbortSignal
): Promise<Record<string, FilmCacheRecord>> {
  if (ttids.length === 0) return {};
  const out: FilmRecords = {};
  for (const tt of ttids) out[tt] = emptyFilmRecord(tt);
  // One after another: list builds fetch many batches and keep the load on Wikidata low.
  await fetchFilmCore(ttids, out, { signal });
  await fetchFilmCredits(ttids, out, { signal });
  await fetchFilmSubjects(ttids, out, { signal });
  return out;
}

export async function fetchPeople(
  nconsts: string[],
  signal?: AbortSignal,
  quick = false
): Promise<Record<string, PersonCacheRecord>> {
  if (nconsts.length === 0) return {};
  const out: Record<string, PersonCacheRecord> = {};
  const q = `
SELECT ?nimdb ?person ?personLabel ?birth ?birthPrec ?death ?deathPrec
WHERE {
  VALUES ?nimdb { ${quoted(nconsts)} }
  ?person wdt:P345 ?nimdb .
  OPTIONAL { ?person wdt:P569 ?birth . OPTIONAL { ?person p:P569 / psv:P569 / wikibase:timePrecision ?birthPrec } }
  OPTIONAL { ?person wdt:P570 ?death . OPTIONAL { ?person p:P570 / psv:P570 / wikibase:timePrecision ?deathPrec } }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGUAGES}". }
}
`;

  for (const row of await runSparql(q, 4, signal, quick)) {
    const nimdb = val(row, 'nimdb');
    if (!nimdb) continue;
    const bp = val(row, 'birthPrec');
    const dp = val(row, 'deathPrec');
    out[nimdb] = {
      qid: qidFromUri(val(row, 'person')),
      name: labelVal(row, 'personLabel'),
      nconst: nimdb,
      birth: applyPrecision(parseDt(val(row, 'birth')), bp),
      birth_precision: bp ? Math.trunc(Number(bp)) : null,
      death: applyPrecision(parseDt(val(row, 'death')), dp),
      death_precision: dp ? Math.trunc(Number(dp)) : null,
    };
  }
  return out;
}

export async function fetchPeopleByQid(
  qids: string[],
  signal?: AbortSignal,
  quick = false
): Promise<Record<string, PersonCacheRecord>> {
  const valid = qids.filter((q) => q && q.startsWith('Q'));
  if (valid.length === 0) return {};
  const values = valid.map((q) => `wd:${q}`).join(' ');
  const out: Record<string, PersonCacheRecord> = {};
  const q = `
SELECT ?person ?personLabel ?nimdb ?birth ?birthPrec ?death ?deathPrec
WHERE {
  VALUES ?person { ${values} }
  OPTIONAL { ?person wdt:P345 ?nimdb }
  OPTIONAL { ?person wdt:P569 ?birth . OPTIONAL { ?person p:P569 / psv:P569 / wikibase:timePrecision ?birthPrec } }
  OPTIONAL { ?person wdt:P570 ?death . OPTIONAL { ?person p:P570 / psv:P570 / wikibase:timePrecision ?deathPrec } }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LABEL_LANGUAGES}". }
}
`;

  for (const row of await runSparql(q, 4, signal, quick)) {
    const qid = qidFromUri(val(row, 'person'));
    if (!qid) continue;
    const bp = val(row, 'birthPrec');
    const dp = val(row, 'deathPrec');
    const rec: PersonCacheRecord = {
      qid,
      name: labelVal(row, 'personLabel'),
      nconst: val(row, 'nimdb'),
      birth: applyPrecision(parseDt(val(row, 'birth')), bp),
      birth_precision: bp ? Math.trunc(Number(bp)) : null,
      death: applyPrecision(parseDt(val(row, 'death')), dp),
      death_precision: dp ? Math.trunc(Number(dp)) : null,
    };
    out[qid] = rec;
    if (rec.nconst) {
      out[rec.nconst] = rec;
    }
  }
  return out;
}
