import releasesOverrideJson from '../../data/overrides/releases.json';
import { addDate, dayOrder, isDay, mmdd } from './dateEntry';
import { fmtDmy } from './calendar';
import type { DateEntry, ParsedIsoDate, ReleaseFact } from './types';

/** Premieres: which release is the world premiere, and which count as national ones. */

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
export const RELEASE_KINDS = new Set([
  'premiere',
  'release_pl',
  'release_us',
  'release_gb',
  'release_imdb',
]);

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

export function earliestAnyReleaseYear(releases: ReleaseFact[]): number | null {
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
  if (
    (r.country_qid && POLAND_QIDS.has(r.country_qid)) ||
    (r.place_qid && POLAND_QIDS.has(r.place_qid))
  ) {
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
    [
      'New York City',
      'New York',
      'Los Angeles',
      'Hollywood',
      'Chicago',
      'San Francisco',
      'US',
    ].includes(place)
  ) {
    return true;
  }
  return false;
}

export function loadReleaseOverrides(): Record<string, DateEntry[]> {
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

export function applyReleaseOverrides(
  ttId: string,
  dates: DateEntry[],
  overrides: Record<string, DateEntry[]>
): DateEntry[] {
  const ov = overrides[ttId];
  if (!ov) return dates;
  const kept = dates.filter((d) => !RELEASE_KINDS.has(d.kind));
  return [...ov.map((x) => ({ ...x })), ...kept];
}

export function emitReleases(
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
