import { creditName, emitPerson, mergePeople } from './credits';
import { addDate } from './dateEntry';
import {
  applyReleaseOverrides,
  earliestAnyReleaseYear,
  emitReleases,
  loadReleaseOverrides,
  RELEASE_KINDS,
} from './releases';
import { SharedCache } from './storage';
import { autoStoryDates, loadStoryOverrides } from './stories';
import { loadDefaultCalendar, themedDatesFor } from './themed';
import { cleanFilmLabel } from './titleLabels';
import type {
  BuildProgress,
  CoverageStats,
  DateEntry,
  DatesDataset,
  FilmCacheRecord,
  ImportedTitle,
  PersonCacheRecord,
  ThemedDay,
  TitleRecord,
  PersonCredit,
} from './types';
import { isSeriesType } from './titleTypes';
import * as wikidata from './wikidata';

const FILM_BATCH = 60;
const PEOPLE_BATCH = 120;

export function buildOneRecord(
  t: ImportedTitle & { id: string },
  recF?: Partial<FilmCacheRecord> | null,
  people?: Record<string, PersonCacheRecord> | null,
  looked?: Set<string>,
  matched?: Set<string>,
  storyOverrides?: Record<string, DateEntry[]>,
  releaseOverrides?: Record<string, DateEntry[]>,
  calendar?: ThemedDay[]
): TitleRecord {
  const film = recF || {};
  const peopleMap = people || {};
  const dates: DateEntry[] = [];
  const storyOv = storyOverrides ?? loadStoryOverrides();
  const relOv = releaseOverrides ?? loadReleaseOverrides();
  const cal = calendar ?? loadDefaultCalendar();

  const releases = [...(film.releases || [])];
  emitReleases(dates, releases, t.imdb_release);

  const directors = mergePeople([t.directors, film.directors]);
  const writers = mergePeople([t.writers, film.writers]);
  const composers = mergePeople([t.composers, film.composers]);
  const listCast = t.cast || [];
  const wdCast = film.cast || [];
  const cast =
    listCast.length > 0
      ? mergePeople([listCast, wdCast], 5)
      : mergePeople([wdCast], 5);

  for (const d of directors) emitPerson(dates, d, 'director', peopleMap, looked, matched);
  for (const w of writers) emitPerson(dates, w, 'writer', peopleMap, looked, matched);
  for (const c of composers) emitPerson(dates, c, 'composer', peopleMap, looked, matched);
  for (const c of cast) emitPerson(dates, c, 'cast', peopleMap, looked, matched);
  // Crew after the main credits: someone who both directed and produced a film
  // is named once, as its director (dates of one person on one day count once).
  const crew = {
    authors: mergePeople([film.authors]),
    cinematographers: mergePeople([film.cinematographers]),
    editors: mergePeople([film.editors]),
    producers: mergePeople([film.producers]),
  };
  for (const p of crew.authors) emitPerson(dates, p, 'author', peopleMap, looked, matched);
  for (const p of crew.cinematographers) emitPerson(dates, p, 'cinematographer', peopleMap, looked, matched);
  for (const p of crew.editors) emitPerson(dates, p, 'editor', peopleMap, looked, matched);
  for (const p of crew.producers) emitPerson(dates, p, 'producer', peopleMap, looked, matched);

  const curated = storyOv[t.id] || [];
  for (const s of curated) {
    const item: DateEntry = {
      date: s.date,
      year: s.year,
      kind: s.kind,
      description: s.description,
      person: s.person ?? null,
      confidence: s.confidence || 'high',
      source: s.source || 'curated',
    };
    if (s.holiday_name) item.holiday_name = s.holiday_name;
    addDate(dates, item);
  }

  if (curated.length === 0) {
    for (const s of autoStoryDates(film.subjects || [])) {
      addDate(dates, s);
    }
  }

  // Backfill title from Wikidata when imported from raw tt IDs
  const hasPlaceholderTitle = !t.title || t.title === t.id;
  const labelEn = cleanFilmLabel(film.label_en);
  const labelPl = cleanFilmLabel(film.label_pl);
  const resolvedTitle = hasPlaceholderTitle ? labelEn || labelPl || t.title || t.id : t.title;
  const titlePl = labelPl || resolvedTitle;
  const genres = mergeGenres(t.genres, film.genres);
  const names = (list: PersonCredit[]) =>
    list.map((p) => creditName(p, peopleMap)).filter((n): n is string => Boolean(n));
  const resolvedYear = t.year ?? earliestAnyReleaseYear(releases);

  for (const item of themedDatesFor(
    {
      ...t,
      title: resolvedTitle,
      title_pl: titlePl,
      genres,
    },
    film.subjects || [],
    cal
  )) {
    addDate(dates, item);
  }

  const finalDates = applyReleaseOverrides(t.id, dates, relOv);

  return {
    title: resolvedTitle,
    title_pl: titlePl,
    original_title: hasPlaceholderTitle ? resolvedTitle : t.original_title || resolvedTitle,
    year: resolvedYear,
    id: t.id,
    type: t.type || 'movie',
    imdb_rating: t.imdb_rating ?? film.imdb_rating ?? null,
    genres,
    directors: directors.map((d) => creditName(d, peopleMap)).filter((n): n is string => Boolean(n)),
    writers: writers.map((w) => creditName(w, peopleMap)).filter((n): n is string => Boolean(n)),
    composers: composers.map((c) => creditName(c, peopleMap)).filter((n): n is string => Boolean(n)),
    cast: names(cast),
    ...(crew.authors.length ? { authors: names(crew.authors) } : {}),
    ...(crew.cinematographers.length ? { cinematographers: names(crew.cinematographers) } : {}),
    ...(crew.editors.length ? { editors: names(crew.editors) } : {}),
    ...(crew.producers.length ? { producers: names(crew.producers) } : {}),
    ...(film.links && Object.keys(film.links).length ? { links: { ...film.links } } : {}),
    dates: finalDates,
  };
}

/** The list's own genres first, then Wikidata's, each name once whatever its case. */
export function mergeGenres(
  listGenres?: string[] | null,
  wdGenres?: string[] | null
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of [...(listGenres || []), ...(wdGenres || [])]) {
    const k = g.trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(g.trim());
  }
  return out;
}

export function coverageStats(records: TitleRecord[]): CoverageStats {
  const stats: CoverageStats = {
    titles: records.length,
    with_any_date: 0,
    with_release_day: 0,
    with_polish_premiere: 0,
    with_person_day: 0,
    with_story_or_event: 0,
  };
  for (const r of records) {
    const dates = r.dates || [];
    if (dates.length > 0) stats.with_any_date++;
    if (dates.some((d) => RELEASE_KINDS.has(d.kind) && Boolean(d.date))) {
      stats.with_release_day++;
    }
    if (dates.some((d) => d.kind === 'release_pl')) {
      stats.with_polish_premiere++;
    }
    if (dates.some((d) => (d.kind === 'birth' || d.kind === 'death') && Boolean(d.date))) {
      stats.with_person_day++;
    }
    if (dates.some((d) => ['story', 'event', 'thematic', 'holiday'].includes(d.kind))) {
      stats.with_story_or_event++;
    }
  }
  return stats;
}

function resolveFromFilmCache(
  cache: SharedCache,
  title: string,
  year?: number | null
): string | null {
  const cached = cache.resolveTitle(title, year);
  if (cached) return cached;
  const want = (title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!want) return null;
  const hits: string[] = [];
  for (const [tt, rec] of Object.entries(cache.films)) {
    const labels = [rec.label_en, rec.label_pl];
    const names = new Set(
      labels
        .filter((x): x is string => Boolean(x))
        .map((x) => x.trim().toLowerCase().replace(/\s+/g, ' '))
    );
    if (!names.has(want)) continue;
    const years = new Set<number>();
    for (const r of rec.releases || []) {
      if (r.date?.year) years.add(Math.trunc(r.date.year));
    }
    if (!year || years.size === 0 || years.has(Math.trunc(year))) {
      hits.push(tt);
    }
  }
  return hits[0] || null;
}

export async function buildDatasetInBrowser(
  listName: string,
  rawTitles: ImportedTitle[],
  options?: {
    force?: boolean;
    cache?: SharedCache;
    onProgress?: (p: BuildProgress) => void;
    signal?: AbortSignal;
    /** Series already left out before the build (by the import), added to the count. */
    skippedSeries?: number;
  }
): Promise<{ dataset: DatesDataset; resolvedTitles: ImportedTitle[] }> {
  const force = options?.force ?? false;
  const cache = options?.cache ?? (await SharedCache.load());
  const onProgress = options?.onProgress;
  const signal = options?.signal;

  const titles: ImportedTitle[] = rawTitles.map((t) => ({ ...t }));
  const unresolvedCount = titles.filter((t) => !t.id).length;

  if (unresolvedCount > 0) {
    let done = 0;
    for (let i = 0; i < titles.length; i++) {
      const t = titles[i];
      if (t.id) {
        cache.rememberTitle(t.title, t.year, t.id);
        continue;
      }
      done++;
      onProgress?.({
        phase: 'resolve',
        message: `Resolving "${t.title}" (${t.year || '?'}) [${done}/${unresolvedCount}]…`,
        current: done,
        total: unresolvedCount,
      });

      const fromCache = resolveFromFilmCache(cache, t.title, t.year);
      if (fromCache) {
        t.id = fromCache;
        t.resolved_via = 'cache';
        cache.rememberTitle(t.title, t.year, fromCache);
        continue;
      }

      const hits = await wikidata.resolveTitleYear(t.title, t.year, signal);
      await wikidata.sleep(600, signal);
      const tt: string | null = hits[0]?.id || null;

      if (tt) {
        t.id = tt;
        t.resolved_via = 'wikidata';
        cache.rememberTitle(t.title, t.year, tt);
        await cache.save();
      }
    }
  }

  const withIds = titles.filter((t): t is ImportedTitle & { id: string } => Boolean(t.id));
  const missingFilms = Array.from(
    new Set(withIds.map((t) => t.id).filter((tt) => force || !cache.films[tt]))
  );

  if (missingFilms.length > 0) {
    const batches = wikidata.chunks(missingFilms, FILM_BATCH);
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      onProgress?.({
        phase: 'films',
        message: `Fetching film facts from Wikidata (batch ${i + 1}/${batches.length}, ${batch.length} titles)…`,
        current: i + 1,
        total: batches.length,
      });
      const part = await wikidata.fetchFilmData(batch, signal);
      for (const [tt, rec] of Object.entries(part)) {
        cache.films[tt] = rec;
      }
      await cache.save();
      if (i + 1 < batches.length) {
        await wikidata.sleep(900, signal);
      }
    }
  }

  // Films only: leave out what the import or Wikidata says is a TV series or episode.
  const isSeries = (t: ImportedTitle & { id: string }) =>
    isSeriesType(t.type) || cache.films[t.id]?.is_series === true;
  const seriesIds = new Set(withIds.filter(isSeries).map((t) => t.id));
  const usable = withIds.filter((t) => !seriesIds.has(t.id));
  const skippedSeries = (options?.skippedSeries ?? 0) + seriesIds.size;

  // Collect missing people (nconsts and qids)
  const nconsts: string[] = [];
  const qids: string[] = [];
  const seenN = new Set<string>();
  const seenQ = new Set<string>();

  for (const t of usable) {
    const recF = cache.films[t.id] || {};
    const merged = mergePeople([
      t.directors,
      t.writers,
      t.composers,
      t.cast,
      ...wikidata.CREDIT_FIELDS.map((f) => recF[f]),
    ]);
    for (const p of merged) {
      if (p.nconst && !seenN.has(p.nconst) && !cache.personByNconst(p.nconst)) {
        seenN.add(p.nconst);
        nconsts.push(p.nconst);
      } else if (p.qid && !p.nconst && !seenQ.has(p.qid) && !cache.people[p.qid]) {
        seenQ.add(p.qid);
        qids.push(p.qid);
      }
    }
  }

  const nBatches = wikidata.chunks(nconsts, PEOPLE_BATCH);
  const qBatches = wikidata.chunks(qids, PEOPLE_BATCH);
  const totalPeopleSteps = nBatches.length + qBatches.length;
  let peopleStep = 0;

  for (const batch of nBatches) {
    peopleStep++;
    onProgress?.({
      phase: 'people',
      message: `Fetching cast & crew dates from Wikidata (${peopleStep}/${totalPeopleSteps}, ${batch.length} people)…`,
      current: peopleStep,
      total: totalPeopleSteps,
    });
    const part = await wikidata.fetchPeople(batch, signal);
    for (const [k, rec] of Object.entries(part)) {
      cache.people[k] = rec;
    }
    for (const n of batch) {
      if (!cache.people[n]) {
        cache.people[n] = { nconst: n, qid: null, name: null, birth: null, death: null, unmatched: true };
      }
    }
    await cache.save();
    await wikidata.sleep(800, signal);
  }

  for (const batch of qBatches) {
    peopleStep++;
    onProgress?.({
      phase: 'people',
      message: `Fetching cast & crew Q-IDs from Wikidata (${peopleStep}/${totalPeopleSteps}, ${batch.length} people)…`,
      current: peopleStep,
      total: totalPeopleSteps,
    });
    const part = await wikidata.fetchPeopleByQid(batch, signal);
    for (const [k, rec] of Object.entries(part)) {
      cache.people[k] = rec;
    }
    for (const q of batch) {
      if (!cache.people[q]) {
        cache.people[q] = { qid: q, nconst: null, name: null, birth: null, death: null, unmatched: true };
      }
    }
    await cache.save();
    await wikidata.sleep(800, signal);
  }

  onProgress?.({
    phase: 'assemble',
    message: `Assembling date connections for ${usable.length} titles…`,
    current: 1,
    total: 1,
  });

  const storyOv = loadStoryOverrides();
  const relOv = loadReleaseOverrides();
  const cal = loadDefaultCalendar();
  const looked = new Set<string>();
  const matched = new Set<string>();

  const records: TitleRecord[] = usable.map((t) =>
    buildOneRecord(t, cache.films[t.id], cache.people, looked, matched, storyOv, relOv, cal)
  );

  const stats = coverageStats(records);
  stats.people_looked_up = looked.size;
  stats.people_matched = matched.size;

  const dataset: DatesDataset = {
    meta: {
      list: listName,
      title_count: records.length,
      coverage: stats,
      built_at: new Date().toISOString().slice(0, 10),
      coverage_people: {
        people_looked_up: looked.size,
        people_matched: matched.size,
      },
      labels_version: wikidata.LABELS_VERSION,
      ...(skippedSeries > 0 ? { skipped_series: skippedSeries } : {}),
    },
    titles: records,
  };

  onProgress?.({
    phase: 'done',
    message:
      `Built ${records.length} titles (${stats.with_any_date} with dates)` +
      (skippedSeries > 0 ? `, left out ${skippedSeries} TV series.` : '.'),
    current: 1,
    total: 1,
  });

  return {
    dataset,
    resolvedTitles: titles.filter((t) => !(t.id && seriesIds.has(t.id)) && !isSeriesType(t.type)),
  };
}
