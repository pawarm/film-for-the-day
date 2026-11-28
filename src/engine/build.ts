import releasesOverrideJson from '../../data/overrides/releases.json';
import storyOverrideJson from '../../data/overrides/story_dates.json';
import { fmtDmy } from './pick';
import { SharedCache } from './storage';
import { loadDefaultCalendar, themedDatesFor } from './themed';
import * as tmdb from './tmdb';
import { cleanFilmLabel } from './titleLabels';
import type {
  BuildProgress,
  CoverageStats,
  DateEntry,
  DatesDataset,
  FilmCacheRecord,
  ImportedTitle,
  ParsedIsoDate,
  PersonCacheRecord,
  PersonCredit,
  ReleaseFact,
  SubjectFact,
  ThemedDay,
  TitleRecord,
} from './types';
import { isSeriesType } from './titleTypes';
import * as wikidata from './wikidata';

const POLAND_QIDS = new Set(['Q36']);
const POLAND_NAMES = new Set(['Poland', 'Polska', "Polish People's Republic"]);
const US_QIDS = new Set(['Q30']);
const US_NAMES = new Set(['United States', 'USA', 'United States of America']);
/**
 * US territories. Wikidata files their releases under the US, but a film opening
 * in Puerto Rico a week later isn't a second US premiere.
 */
const US_TERRITORY_QIDS = new Set(['Q1183', 'Q16635', 'Q11703', 'Q16641', 'Q16644']);
const US_TERRITORY_NAMES = new Set([
  'Puerto Rico',
  'Guam',
  'United States Virgin Islands',
  'U.S. Virgin Islands',
  'American Samoa',
  'Northern Mariana Islands',
]);
const UK_QIDS = new Set(['Q145']);
const UK_NAMES = new Set(['United Kingdom', 'Great Britain', 'UK', 'England', 'Scotland', 'Wales']);
const FIRST_CYCLE_YEARS = 2;
const RELEASE_KINDS = new Set([
  'premiere',
  'release_pl',
  'release_us',
  'release_gb',
  'release_imdb',
]);
const FILM_BATCH = 60;
const PEOPLE_BATCH = 120;

const GENERIC_SUBJECT_RE =
  /^(world\s+war\s*(i{1,2}|1|2|one|two)|pierwsza\s+wojna\s+światowa|druga\s+wojna\s+światowa|ww[i1]{1,2}|cold\s+war|wojna\s+korea[nń]ska|vietnam\s+war|contemporary\s+(era|history|times)|modern\s+(era|times|history)|middle\s+ages|średniowiecze|\d{1,2}(st|nd|rd|th)\s+century|[xvi]+\s+wiek|\d{4}s|lata\s+\d{2})$/i;
const DECADE_RE = /^\d{3}0s$|^\d{4}s$|^lata\s+\d{2}/i;

function mmdd(month?: number | null, day?: number | null): string | null {
  if (!month || !day) return null;
  return `${String(Math.trunc(month)).padStart(2, '0')}-${String(Math.trunc(day)).padStart(2, '0')}`;
}

function isDay(dt?: ParsedIsoDate | null, precision?: number | null): dt is ParsedIsoDate & { month: number; day: number } {
  if (!dt || !dt.month || !dt.day) return false;
  if (precision !== null && precision !== undefined && precision < 11) return false;
  return true;
}

/** Sorts dates by day: 2023-12-01 before 2023-12-07. */
function dayOrder(d: { year?: number | null; month?: number | null; day?: number | null }): number {
  return (d.year ?? 0) * 10000 + (d.month ?? 0) * 100 + (d.day ?? 0);
}

function earliestDayRelease(releases: ReleaseFact[]): ReleaseFact | null {
  let bestKey: [number, number, number] | null = null;
  let bestRel: ReleaseFact | null = null;
  for (const r of releases) {
    if (!isDay(r.date, r.precision)) continue;
    const d = r.date;
    if (d.year === null || d.year === undefined) continue;
    const key: [number, number, number] = [d.year, d.month, d.day];
    if (
      !bestKey ||
      key[0] < bestKey[0] ||
      (key[0] === bestKey[0] && key[1] < bestKey[1]) ||
      (key[0] === bestKey[0] && key[1] === bestKey[1] && key[2] < bestKey[2])
    ) {
      bestKey = key;
      bestRel = r;
    }
  }
  return bestRel;
}

/**
 * Where the world premiere was, among the releases dated that day. A festival
 * says it best; a lone release names its own place; when several countries
 * open together the US, as the main market, stands for them (Elf: the US and
 * Canada); and when that still leaves several, none is named rather than
 * whichever Wikidata happens to list first (Alien: Romulus opened in 27).
 */
function premierePlace(sameDay: ReleaseFact[]): string | null {
  const named = (r: ReleaseFact) => r.place || r.country || null;
  const festival = sameDay.find(isFestival);
  if (festival) return named(festival);
  if (sameDay.length === 1) return named(sameDay[0]);
  const us = sameDay.find(isUsNationalOrCity);
  if (us) return named(us);
  const places = new Set(sameDay.map(named).filter(Boolean));
  return places.size === 1 ? [...places][0] : null;
}

/**
 * Whether Wikidata knows of a release before `day` only by its year or month.
 * Then the real premiere's day is unknown, and the first full date is a later
 * release, not the premiere (The Rocky Horror Picture Show: "1975", then
 * Germany on 24 June 1977).
 */
function hasEarlierVagueRelease(releases: ReleaseFact[], day: ParsedIsoDate): boolean {
  return releases.some((r) => {
    if (isDay(r.date, r.precision)) return false;
    const year = r.date?.year;
    if (typeof year !== 'number' || typeof day.year !== 'number') return false;
    if (year < day.year) return true;
    const month = r.date?.month;
    return (
      year === day.year &&
      (r.precision ?? 0) >= 10 &&
      typeof month === 'number' &&
      typeof day.month === 'number' &&
      month < day.month
    );
  });
}

function earliestAnyReleaseYear(releases: ReleaseFact[]): number | null {
  let minYear: number | null = null;
  for (const r of releases) {
    const y = r.date?.year;
    if (typeof y === 'number' && Number.isInteger(y)) {
      if (minYear === null || y < minYear) {
        minYear = y;
      }
    }
  }
  return minYear;
}

function isPoland(r: ReleaseFact): boolean {
  if ((r.country_qid && POLAND_QIDS.has(r.country_qid)) || (r.place_qid && POLAND_QIDS.has(r.place_qid))) {
    return true;
  }
  if ((r.country_code || '').toUpperCase() === 'PL') return true;
  if (POLAND_NAMES.has(r.country || '') || POLAND_NAMES.has(r.place || '')) return true;
  return false;
}

function isFestival(r: ReleaseFact): boolean {
  const place = `${(r.place || '').toLowerCase()} ${r.kind_hint || ''}`;
  const hints = [
    'film festival',
    'festival',
    'fest ',
    'fest,',
    'sundance',
    'cannes',
    'telluride',
    'toronto',
    'venice',
    'berlinale',
    'tiff',
    'festivalu',
  ];
  return hints.some((h) => place.includes(h)) || r.kind_hint === 'festival';
}

function isUk(r: ReleaseFact): boolean {
  if ((r.country_qid && UK_QIDS.has(r.country_qid)) || (r.place_qid && UK_QIDS.has(r.place_qid))) {
    return true;
  }
  const code = (r.country_code || '').toUpperCase();
  if (code === 'GB' || code === 'UK') return true;
  if (UK_NAMES.has(r.country || '') || UK_NAMES.has(r.place || '')) return true;
  return false;
}

function isUsTerritory(r: ReleaseFact): boolean {
  return (
    (r.place_qid !== null && r.place_qid !== undefined && US_TERRITORY_QIDS.has(r.place_qid)) ||
    US_TERRITORY_NAMES.has(r.place || '') ||
    US_TERRITORY_NAMES.has(r.country || '')
  );
}

function isUsNationalOrCity(r: ReleaseFact): boolean {
  if (isUsTerritory(r)) return false;
  if (US_NAMES.has(r.country || '') || (r.country_qid && US_QIDS.has(r.country_qid))) {
    return true;
  }
  if ((r.country_code || '').toUpperCase() === 'US') return true;
  const place = r.place || '';
  if (US_NAMES.has(place) || (r.place_qid && US_QIDS.has(r.place_qid))) return true;
  if (
    ['New York City', 'New York', 'Los Angeles', 'Hollywood', 'Chicago', 'San Francisco', 'US'].includes(
      place
    )
  ) {
    return true;
  }
  return false;
}

function addDate(dates: DateEntry[], item: DateEntry): void {
  const key = `${item.date ?? ''}|${item.year ?? ''}|${item.kind}|${item.person ?? ''}|${item.holiday_name ?? ''}`;
  for (const existing of dates) {
    const ekey = `${existing.date ?? ''}|${existing.year ?? ''}|${existing.kind}|${existing.person ?? ''}|${existing.holiday_name ?? ''}`;
    if (ekey === key) return;
  }
  dates.push(item);
}

function loadStoryOverrides(): Record<string, DateEntry[]> {
  const raw = (storyOverrideJson as { titles?: Record<string, { dates?: DateEntry[] } | DateEntry[]> })
    .titles || {};
  const out: Record<string, DateEntry[]> = {};
  for (const [tid, rec] of Object.entries(raw)) {
    if (Array.isArray(rec)) {
      out[tid] = rec;
    } else if (rec && Array.isArray(rec.dates)) {
      out[tid] = rec.dates;
    }
  }
  return out;
}

function loadReleaseOverrides(): Record<string, DateEntry[]> {
  const raw =
    (releasesOverrideJson as { titles?: Record<string, { dates?: DateEntry[] } | DateEntry[]> })
      .titles || {};
  const out: Record<string, DateEntry[]> = {};
  for (const [tid, rec] of Object.entries(raw)) {
    if (tid.startsWith('_')) continue;
    if (Array.isArray(rec)) {
      out[tid] = rec;
    } else if (rec && Array.isArray(rec.dates)) {
      out[tid] = rec.dates;
    }
  }
  return out;
}

function applyReleaseOverrides(
  ttId: string,
  dates: DateEntry[],
  overrides: Record<string, DateEntry[]>
): DateEntry[] {
  const ov = overrides[ttId];
  if (!ov) return dates;
  const kept = dates.filter((d) => !RELEASE_KINDS.has(d.kind));
  return [...ov.map((x) => ({ ...x })), ...kept];
}

function isGenericSubject(label?: string | null): boolean {
  const lab = (label || '').trim();
  if (!lab) return true;
  if (GENERIC_SUBJECT_RE.test(lab) || DECADE_RE.test(lab)) return true;
  if (/\d{1,2}(st|nd|rd|th)\s+century/i.test(lab)) return true;
  const specific =
    /\b(battle|bitwa|massacre|masakra|assassination|zamach|landing|sinking|zatonięcie|raid|offensive)\b/i.test(
      lab
    );
  if (/\b(century|wiek|decade|millennium|era)\b/i.test(lab) && !/\d{4}-\d{2}-\d{2}/.test(lab)) {
    if (!specific) return true;
  }
  if (
    /\b(civil\s+war|world\s+war|cold\s+war|wojna(\s+secesyjna|\s+światowa)?|conflict|wojna)\b/i.test(
      lab
    )
  ) {
    if (!specific) return true;
  }
  return false;
}

function autoStoryDates(subjects: SubjectFact[]): DateEntry[] {
  const out: DateEntry[] = [];
  for (const s of subjects || []) {
    const label = s.label || '';
    if (isGenericSubject(label)) continue;
    const point = s.point;
    if (!isDay(point)) continue;
    if (point.month === 1 && point.day === 1) continue;
    const start = s.start;
    const end = s.end;
    if (
      start &&
      end &&
      start.year !== null &&
      start.year !== undefined &&
      end.year !== null &&
      end.year !== undefined
    ) {
      if (Math.trunc(end.year) - Math.trunc(start.year) > 1) continue;
    }
    const kind = s.rel === 'set_in_period' || s.rel === 'narrative_universe' ? 'story' : 'event';
    const desc = `Wikidata subject / event: ${label} (${fmtDmy(point.day, point.month, point.year)}).`;
    out.push({
      date: mmdd(point.month, point.day),
      year: point.year,
      kind,
      description: desc,
      person: null,
      confidence: 'medium',
      source: 'wikidata',
      subject_qid: s.qid || null,
    });
  }
  return out;
}

function emitReleases(
  dates: DateEntry[],
  releases: ReleaseFact[],
  imdbRelease?: { year: number | null; month: number | null; day: number | null } | null
): void {
  const orig = earliestDayRelease(releases);
  let origYear: number | null = null;
  if (orig && isDay(orig.date) && hasEarlierVagueRelease(releases, orig.date)) {
    // The premiere's day is unknown: name no world premiere, but still count
    // national releases from the year the film came out.
    origYear = earliestAnyReleaseYear(releases);
  } else if (orig && isDay(orig.date)) {
    const d = orig.date;
    origYear = d.year;
    const sameDay = releases.filter(
      (r) => isDay(r.date, r.precision) && dayOrder(r.date) === dayOrder(d)
    );
    const where = premierePlace(sameDay);
    let desc = 'World premiere';
    if (where) desc += ` (${where})`;
    desc += ` ${fmtDmy(d.day, d.month, d.year)}`;
    addDate(dates, {
      date: mmdd(d.month, d.day),
      year: d.year,
      kind: 'premiere',
      description: desc,
      person: null,
      confidence: 'high',
      source: orig.source || 'wikidata',
    });
  }

  const usReleases: ReleaseFact[] = [];
  for (const r of releases) {
    if (!isDay(r.date, r.precision)) continue;
    const d = r.date;
    if (origYear && d.year && d.year > origYear + FIRST_CYCLE_YEARS) continue;
    const src = r.source || 'wikidata';
    if (isPoland(r)) {
      addDate(dates, {
        date: mmdd(d.month, d.day),
        year: d.year,
        kind: 'release_pl',
        description: `Polish premiere ${fmtDmy(d.day, d.month, d.year)}`,
        person: null,
        confidence: 'high',
        source: src,
        country: 'PL',
      });
    } else if (isUk(r) && !isFestival(r)) {
      addDate(dates, {
        date: mmdd(d.month, d.day),
        year: d.year,
        kind: 'release_gb',
        description: `UK premiere ${fmtDmy(d.day, d.month, d.year)}`,
        person: null,
        confidence: 'high',
        source: src,
        country: 'GB',
      });
    } else if (isUsNationalOrCity(r) && !isFestival(r)) {
      usReleases.push(r);
    }
  }

  // The first US date is the premiere, often in one city; a later one is the
  // film opening across the country (Casablanca: New York in November 1942,
  // everywhere in January 1943).
  usReleases.sort((a, b) => dayOrder(a.date) - dayOrder(b.date));
  usReleases.forEach((r, i) => {
    const d = r.date;
    // Checked as a full day when collected; this narrows the type again.
    if (!d.month || !d.day) return;
    const on = fmtDmy(d.day, d.month, d.year);
    const where = r.place || r.country;
    const named = where && !US_NAMES.has(where) && where !== 'US' && where !== 'USA';
    const first = i === 0 || dayOrder(d) === dayOrder(usReleases[0].date);
    addDate(dates, {
      date: mmdd(d.month, d.day),
      year: d.year,
      kind: 'release_us',
      description: first
        ? named
          ? `US premiere (${where}) ${on}`
          : `US premiere ${on}`
        : `US wide release ${on}`,
      person: null,
      confidence: 'high',
      source: r.source || 'wikidata',
      country: 'US',
      ...(first ? {} : { release_stage: 'wide' as const }),
    });
  });

  if (imdbRelease && isDay(imdbRelease, 11)) {
    addDate(dates, {
      date: mmdd(imdbRelease.month, imdbRelease.day),
      year: imdbRelease.year,
      kind: 'release_imdb',
      description: `Premiere date according to IMDb ${fmtDmy(imdbRelease.day, imdbRelease.month, imdbRelease.year)}`,
      person: null,
      confidence: 'high',
      source: 'imdb',
    });
  }
}

function personInfo(
  p: PersonCredit,
  people: Record<string, PersonCacheRecord>
): PersonCacheRecord | null {
  if (p.nconst && people[p.nconst]) return people[p.nconst];
  if (p.qid && people[p.qid]) return people[p.qid];
  if (p.tmdb_id && people[`tmdb:${p.tmdb_id}`]) return people[`tmdb:${p.tmdb_id}`];
  if (p.nconst) {
    for (const rec of Object.values(people)) {
      if (rec.nconst === p.nconst) return rec;
    }
  }
  return null;
}

/** Older caches hold bare Q-ids where Wikidata had no English or Polish name. */
function usableName(name: string | null | undefined): string | null {
  const n = (name || '').trim();
  return n && !/^Q\d+$/.test(n) ? n : null;
}

/** The person's display name: the people cache first, then the credit itself. */
function creditName(
  p: PersonCredit,
  people: Record<string, PersonCacheRecord>
): string | null {
  const info = personInfo(p, people);
  return usableName(info && !info.unmatched ? info.name : null) || usableName(p.name);
}

function emitPerson(
  dates: DateEntry[],
  p: PersonCredit,
  roleKey: 'director' | 'writer' | 'composer' | 'cast',
  people: Record<string, PersonCacheRecord>,
  looked?: Set<string>,
  matched?: Set<string>
): void {
  const personKey = p.nconst || p.qid || (p.tmdb_id ? `tmdb:${p.tmdb_id}` : null);
  const name = creditName(p, people);
  if (personKey && looked) looked.add(personKey);

  const info = personInfo(p, people);
  let birth: ParsedIsoDate | null | undefined;
  let death: ParsedIsoDate | null | undefined;
  let bp: number | null | undefined;
  let dp: number | null | undefined;

  if (info && !info.unmatched) {
    if (personKey && matched) matched.add(personKey);
    birth = info.birth;
    death = info.death;
    bp = info.birth_precision;
    dp = info.death_precision;
  } else {
    birth = p.birth;
    death = p.death;
    bp = p.birth_precision;
    dp = p.death_precision;
  }

  // Without a name the sentence would read "null was born…"; skip the person.
  if (!name) return;
  const role = roleKey === 'cast' && p.voice ? 'voice' : roleKey;

  if (isDay(birth, bp) && !(birth.month === 1 && birth.day === 1)) {
    addDate(dates, {
      date: mmdd(birth.month, birth.day),
      year: birth.year,
      kind: 'birth',
      description: `${name} was born ${fmtDmy(birth.day, birth.month, birth.year)}`,
      person: name,
      role,
      confidence: 'high',
      source: 'wikidata',
    });
  }

  if (isDay(death, dp) && !(death.month === 1 && death.day === 1)) {
    addDate(dates, {
      date: mmdd(death.month, death.day),
      year: death.year,
      kind: 'death',
      description: `${name} died ${fmtDmy(death.day, death.month, death.year)}`,
      person: name,
      role,
      confidence: 'high',
      source: 'wikidata',
    });
  }
}

function mergePeople(
  lists: Array<PersonCredit[] | undefined | null>,
  limit?: number
): PersonCredit[] {
  const seen = new Set<string>();
  const out: PersonCredit[] = [];
  for (const lst of lists) {
    for (const p of lst || []) {
      const key = p.nconst || p.qid || (p.tmdb_id ? `tmdb:${p.tmdb_id}` : null) || p.name;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(p);
      if (limit && out.length >= limit) return out;
    }
  }
  return out;
}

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
  const resolvedYear = t.year ?? earliestAnyReleaseYear(releases);

  for (const item of themedDatesFor(
    {
      ...t,
      title: resolvedTitle,
      title_pl: titlePl,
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
    imdb_rating: t.imdb_rating ?? null,
    genres: t.genres || [],
    directors: directors.map((d) => creditName(d, peopleMap)).filter((n): n is string => Boolean(n)),
    writers: writers.map((w) => creditName(w, peopleMap)).filter((n): n is string => Boolean(n)),
    composers: composers.map((c) => creditName(c, peopleMap)).filter((n): n is string => Boolean(n)),
    cast: cast.map((c) => creditName(c, peopleMap)).filter((n): n is string => Boolean(n)),
    dates: finalDates,
  };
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

async function enrichWithTmdb(
  tt: string,
  rec: FilmCacheRecord,
  signal?: AbortSignal
): Promise<FilmCacheRecord> {
  if (!tmdb.getTmdbApiKey()) return rec;
  const copy: FilmCacheRecord = {
    ...rec,
    releases: [...(rec.releases || [])],
  };
  try {
    const tmdbRel = await tmdb.releaseDates(tt, signal);
    const existing = new Set(
      copy.releases.map(
        (r) => `${r.date?.iso ?? ''}|${r.country_code || r.country_qid || r.place || ''}`
      )
    );
    for (const r of tmdbRel) {
      const k = `${r.date?.iso ?? ''}|${r.country_code || ''}`;
      if (existing.has(k)) continue;
      copy.releases.push(r);
      existing.add(k);
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
  }

  if (!copy.credits_enriched || (copy.directors.length === 0 && copy.cast.length === 0)) {
    try {
      const creds = await tmdb.credits(tt, signal);
      for (const field of ['directors', 'writers', 'composers', 'cast'] as const) {
        if (copy[field].length === 0 && creds[field].length > 0) {
          copy[field] = creds[field];
        }
      }
      copy.credits_enriched = true;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
    }
  }

  return copy;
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
      let tt: string | null = hits[0]?.id || null;
      let via: string | undefined = tt ? 'wikidata' : undefined;

      if (!tt && tmdb.getTmdbApiKey()) {
        tt = await tmdb.resolveTitleYear(t.title, t.year, signal);
        if (tt) via = 'tmdb';
      }

      if (tt) {
        t.id = tt;
        t.resolved_via = via;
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
        cache.films[tt] = tmdb.getTmdbApiKey()
          ? await enrichWithTmdb(tt, rec, signal)
          : rec;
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

  // Collect missing people (nconsts, qids, and TMDB person IDs)
  const nconsts: string[] = [];
  const qids: string[] = [];
  const tmdbPersonIds: number[] = [];
  const seenN = new Set<string>();
  const seenQ = new Set<string>();
  const seenTmdb = new Set<number>();

  for (const t of usable) {
    const recF = cache.films[t.id] || {};
    const merged = mergePeople([
      t.directors,
      t.writers,
      t.composers,
      t.cast,
      recF.directors,
      recF.writers,
      recF.composers,
      recF.cast,
    ]);
    for (const p of merged) {
      if (p.nconst && !seenN.has(p.nconst) && !cache.personByNconst(p.nconst)) {
        seenN.add(p.nconst);
        nconsts.push(p.nconst);
      } else if (p.qid && !p.nconst && !seenQ.has(p.qid) && !cache.people[p.qid]) {
        seenQ.add(p.qid);
        qids.push(p.qid);
      } else if (
        p.tmdb_id &&
        !p.nconst &&
        !p.qid &&
        !seenTmdb.has(p.tmdb_id) &&
        !cache.personByTmdbId(p.tmdb_id)
      ) {
        seenTmdb.add(p.tmdb_id);
        tmdbPersonIds.push(p.tmdb_id);
      }
    }
  }

  const nBatches = wikidata.chunks(nconsts, PEOPLE_BATCH);
  const qBatches = wikidata.chunks(qids, PEOPLE_BATCH);
  const totalPeopleSteps = nBatches.length + qBatches.length + (tmdbPersonIds.length > 0 ? 1 : 0);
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

  if (tmdbPersonIds.length > 0 && tmdb.getTmdbApiKey()) {
    peopleStep++;
    onProgress?.({
      phase: 'people',
      message: `Fetching TMDB person dates (${tmdbPersonIds.length} people)…`,
      current: peopleStep,
      total: totalPeopleSteps,
    });
    for (const id of tmdbPersonIds) {
      const rec = await tmdb.fetchPersonByTmdbId(id, signal);
      const key = `tmdb:${id}`;
      cache.people[key] = rec || { tmdb_id: id, unmatched: true };
    }
    await cache.save();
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
