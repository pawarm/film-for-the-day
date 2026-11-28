import type { PersonCacheRecord, PersonCredit, ReleaseFact } from './types';
import { parseDt, sleep } from './wikidata';

const BASE = 'https://api.themoviedb.org/3';
const STORAGE_KEY = 'fftd_tmdb_api_key';

const TYPE_MAP: Record<number, string> = {
  1: 'premiere',
  2: 'premiere',
  3: 'theatrical',
  4: 'digital',
  5: 'physical',
  6: 'tv',
};

const COUNTRY_NAMES: Record<string, string> = {
  US: 'United States',
  PL: 'Poland',
  GB: 'United Kingdom',
  FR: 'France',
  DE: 'Germany',
  IT: 'Italy',
  ES: 'Spain',
  JP: 'Japan',
  KR: 'South Korea',
  CA: 'Canada',
  AU: 'Australia',
};

export function getTmdbApiKey(): string | null {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setTmdbApiKey(key: string | null): void {
  try {
    if (key && key.trim()) {
      localStorage.setItem(STORAGE_KEY, key.trim());
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function tmdbGet(
  path: string,
  params?: Record<string, string>,
  signal?: AbortSignal
): Promise<Record<string, unknown> | null> {
  const key = getTmdbApiKey();
  if (!key) return null;
  const search = new URLSearchParams({ ...(params || {}), api_key: key });
  const url = `${BASE}${path}?${search.toString()}`;
  try {
    const resp = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal,
    });
    await sleep(220, signal);
    if (!resp.ok) return null;
    return (await resp.json()) as Record<string, unknown>;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    return null;
  }
}

export async function resolveTitleYear(
  title: string,
  year: number | null | undefined,
  signal?: AbortSignal
): Promise<string | null> {
  if (!getTmdbApiKey()) return null;

  const movieParams: Record<string, string> = {
    query: title,
    include_adult: 'false',
  };
  if (year) movieParams.year = String(Math.trunc(year));
  const movieData = await tmdbGet('/search/movie', movieParams, signal);
  const movieResults = (movieData?.results as Array<{ id: number; release_date?: string }>) || [];
  let chosenMovie = movieResults[0];
  if (year && movieResults.length > 0) {
    const exact = movieResults.filter((r) => (r.release_date || '').slice(0, 4) === String(year));
    if (exact.length > 0) chosenMovie = exact[0];
  }
  if (chosenMovie) {
    const ext = await tmdbGet(`/movie/${chosenMovie.id}/external_ids`, undefined, signal);
    const imdbId = ext?.imdb_id;
    if (typeof imdbId === 'string' && imdbId.startsWith('tt')) {
      return imdbId;
    }
  }

  const tvParams: Record<string, string> = { query: title };
  if (year) tvParams.first_air_date_year = String(Math.trunc(year));
  const tvData = await tmdbGet('/search/tv', tvParams, signal);
  const tvResults = (tvData?.results as Array<{ id: number }>) || [];
  if (tvResults[0]) {
    const ext = await tmdbGet(`/tv/${tvResults[0].id}/external_ids`, undefined, signal);
    const imdbId = ext?.imdb_id;
    if (typeof imdbId === 'string' && imdbId.startsWith('tt')) {
      return imdbId;
    }
  }

  return null;
}

async function findByImdb(
  tt: string,
  signal?: AbortSignal
): Promise<{ kind: 'movie' | 'tv'; id: number } | null> {
  const data = await tmdbGet(`/find/${tt}`, { external_source: 'imdb_id' }, signal);
  if (!data) return null;
  const movies = (data.movie_results as Array<{ id: number }>) || [];
  if (movies.length > 0) return { kind: 'movie', id: movies[0].id };
  const tv = (data.tv_results as Array<{ id: number }>) || [];
  if (tv.length > 0) return { kind: 'tv', id: tv[0].id };
  return null;
}

export async function releaseDates(
  tt: string,
  signal?: AbortSignal
): Promise<ReleaseFact[]> {
  const found = await findByImdb(tt, signal);
  if (!found || found.kind !== 'movie') return [];
  const data = await tmdbGet(`/movie/${found.id}/release_dates`, undefined, signal);
  if (!data) return [];
  const results =
    (data.results as Array<{
      iso_3166_1?: string;
      release_dates?: Array<{
        release_date?: string;
        type?: number;
        note?: string;
      }>;
    }>) || [];

  const out: ReleaseFact[] = [];
  for (const country of results) {
    const cc = country.iso_3166_1 || '';
    for (const rel of country.release_dates || []) {
      const raw = (rel.release_date || '').slice(0, 10);
      if (raw.length < 10) continue;
      const [yStr, mStr, dStr] = raw.split('-');
      let typ = TYPE_MAP[rel.type || 3] || 'theatrical';
      if ((rel.note || '').toLowerCase().includes('festival')) {
        typ = 'festival';
      }
      out.push({
        date: {
          year: Number(yStr),
          month: Number(mStr),
          day: Number(dStr),
          iso: raw,
        },
        precision: 11,
        place: cc,
        country: COUNTRY_NAMES[cc] || cc,
        country_code: cc,
        kind_hint: typ,
        source: 'tmdb',
      });
    }
  }
  return out;
}

export async function credits(
  tt: string,
  signal?: AbortSignal
): Promise<{
  directors: PersonCredit[];
  writers: PersonCredit[];
  composers: PersonCredit[];
  cast: PersonCredit[];
}> {
  const empty = { directors: [], writers: [], composers: [], cast: [] };
  const found = await findByImdb(tt, signal);
  if (!found) return empty;
  const data = await tmdbGet(`/${found.kind}/${found.id}/credits`, undefined, signal);
  if (!data) return empty;

  const directors: PersonCredit[] = [];
  const writers: PersonCredit[] = [];
  const composers: PersonCredit[] = [];
  const crew =
    (data.crew as Array<{ id: number; name: string; job?: string }>) || [];
  for (const c of crew) {
    const job = (c.job || '').toLowerCase();
    const person: PersonCredit = {
      name: c.name,
      tmdb_id: c.id,
      nconst: null,
      qid: null,
    };
    if (job === 'director') {
      directors.push(person);
    } else if (['screenplay', 'writer', 'story', 'teleplay'].includes(job)) {
      writers.push(person);
    } else if (['original music composer', 'music', 'composer'].includes(job)) {
      composers.push(person);
    }
  }

  const rawCast =
    (data.cast as Array<{ id: number; name: string; order?: number }>) || [];
  const cast: PersonCredit[] = rawCast.slice(0, 8).map((c, idx) => ({
    name: c.name,
    tmdb_id: c.id,
    nconst: null,
    qid: null,
    order: c.order ?? idx,
  }));

  return { directors, writers, composers, cast };
}

export async function fetchPersonByTmdbId(
  tmdbId: number,
  signal?: AbortSignal
): Promise<PersonCacheRecord | null> {
  const data = await tmdbGet(`/person/${tmdbId}`, undefined, signal);
  if (!data) return null;
  const birth = typeof data.birthday === 'string' ? parseDt(data.birthday) : null;
  const death = typeof data.deathday === 'string' ? parseDt(data.deathday) : null;
  const imdbId = typeof data.imdb_id === 'string' && data.imdb_id.startsWith('nm')
    ? data.imdb_id
    : null;
  return {
    tmdb_id: tmdbId,
    nconst: imdbId,
    qid: null,
    name: typeof data.name === 'string' ? data.name : null,
    birth,
    birth_precision: birth && birth.month && birth.day ? 11 : null,
    death,
    death_precision: death && death.month && death.day ? 11 : null,
  };
}
