import type { DateEntry, TitleRecord } from './types';
import { storyRegionsFor } from './stories';
import { calendarRegionsFor } from './themed';
import { cleanFilmLabel } from './titleLabels';
import { readPref, writePref } from '../prefs';

export type HomeRegion = 'PL' | 'US' | 'GB' | 'WORLD';

export const DEFAULT_HOME_REGION: HomeRegion = 'PL';
export const HOME_REGION_OPTIONS: Array<{ id: HomeRegion; label: string; code: string }> = [
  { id: 'PL', label: 'Poland', code: 'PL' },
  { id: 'US', label: 'United States', code: 'US' },
  { id: 'GB', label: 'United Kingdom', code: 'UK' },
  { id: 'WORLD', label: 'World', code: 'World' },
];

const REGION_IDS = new Set<HomeRegion>(HOME_REGION_OPTIONS.map((o) => o.id));

/** Home national premiere — same weight `release_pl` used to have. */
const HOME_RELEASE_WEIGHT = 50;
/** US as a major market when it is not home. */
const MAJOR_MARKET_WEIGHT = 42;
/** Other national premieres, and every national date when home is World. */
const OTHER_RELEASE_WEIGHT = 36;

export function parseHomeRegion(raw?: string | null): HomeRegion | null {
  const v = (raw || '').trim().toUpperCase();
  if (REGION_IDS.has(v as HomeRegion)) return v as HomeRegion;
  return null;
}

function regionForLanguage(lang: string): HomeRegion | null {
  const l = lang.toLowerCase().replace('_', '-');
  if (l === 'pl' || l.startsWith('pl-')) return 'PL';
  if (l === 'en-us' || l.startsWith('en-us-')) return 'US';
  if (l === 'en-gb' || l.startsWith('en-gb-')) return 'GB';
  return null;
}

const US_TIME_ZONE =
  /^(?:America\/(?:New_York|Detroit|Louisville|Indianapolis|Chicago|Menominee|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|(?:Indiana|Kentucky|North_Dakota)\/.+)|Pacific\/Honolulu|US\/.+)$/;

/** Use the time zone to fill in or refine English browser settings. */
export function detectHomeRegion(
  langs?: string | readonly string[] | null,
  timeZone?: string
): HomeRegion {
  const list = typeof langs === 'string' ? [langs] : langs || [];
  const languageRegion = list.map(regionForLanguage).find(Boolean);
  if (languageRegion === 'PL' || timeZone === 'Europe/Warsaw') return 'PL';
  if (timeZone === 'Europe/London' || timeZone === 'GB' || timeZone === 'GB-Eire') return 'GB';
  if (timeZone && US_TIME_ZONE.test(timeZone)) return 'US';
  return languageRegion ?? 'WORLD';
}

export function readHomeRegion(): HomeRegion {
  const stored = parseHomeRegion(readPref('homeRegion'));
  if (stored) return stored;
  if (typeof navigator === 'undefined') return detectHomeRegion([]);
  return detectHomeRegion(
    navigator.languages?.length ? navigator.languages : [navigator.language],
    Intl.DateTimeFormat().resolvedOptions().timeZone
  );
}

export function writeHomeRegion(region: HomeRegion): void {
  writePref('homeRegion', region);
}

export function regionLabel(region: HomeRegion): string {
  return HOME_REGION_OPTIONS.find((o) => o.id === region)?.label || region;
}

/** The short mark for the top bar: a country code, or World, which has none. */
export function regionCode(region: HomeRegion): string {
  return HOME_REGION_OPTIONS.find((o) => o.id === region)?.code || region;
}

export function countryFromRelease(item: { kind: string; country?: string | null }): string | null {
  if (item.country) return item.country.toUpperCase();
  if (item.kind === 'release_pl') return 'PL';
  if (item.kind === 'release_us') return 'US';
  if (item.kind === 'release_gb') return 'GB';
  return null;
}

export function isNationalReleaseKind(kind: string): boolean {
  return kind === 'release_pl' || kind === 'release_us' || kind === 'release_gb';
}

export function isReleaseKind(kind: string): boolean {
  return kind === 'premiere' || kind === 'release_imdb' || isNationalReleaseKind(kind);
}

export function nationalReleaseWeight(
  country: string | null | undefined,
  region: HomeRegion
): number {
  if (!country) return OTHER_RELEASE_WEIGHT;
  if (region === 'WORLD') return OTHER_RELEASE_WEIGHT;
  if (country === region) return HOME_RELEASE_WEIGHT;
  if (country === 'US') return MAJOR_MARKET_WEIGHT;
  return OTHER_RELEASE_WEIGHT;
}

function regionIncludes(home: HomeRegion, tags: string[]): boolean {
  if (tags.includes('*')) return true;
  if (home === 'WORLD') return false;
  return tags.includes(home);
}

export function collectionFilmsInRegion(titles: TitleRecord[], home: HomeRegion): TitleRecord[] {
  return titles.filter(
    (title) => !title.collection_regions || regionIncludes(home, title.collection_regions)
  );
}

/**
 * A national premiere counts at home, and the US one everywhere as the major
 * market. Another country's premiere ("premiered in Poland" for someone in the
 * UK) is not a reason to watch a film that day.
 */
export function nationalReleaseInRegion(item: DateEntry, region: HomeRegion): boolean {
  if (!isNationalReleaseKind(item.kind)) return true;
  const country = countryFromRelease(item);
  return country === 'US' || country === region;
}

/**
 * Calendar days and hand-written lines follow the homes they name, as do
 * national premieres. A line that names no home shows everywhere.
 */
export function dateVisibleInRegion(item: DateEntry, region: HomeRegion): boolean {
  if (!nationalReleaseInRegion(item, region)) return false;
  const tags = calendarRegionsFor(item) ?? storyRegionsFor(item);
  if (tags === null) return true;
  return regionIncludes(region, tags);
}

export function countHomePremieres(
  titles: Array<{ dates?: DateEntry[] }>,
  region: HomeRegion
): number {
  if (region === 'WORLD') return 0;
  return titles.filter((t) => (t.dates || []).some((d) => countryFromRelease(d) === region)).length;
}

/** Polish Wikidata label only when Poland is home, and only when it says something new. */
export function localTitle(
  title: string,
  titlePl: string | null | undefined,
  region: HomeRegion
): string | null {
  if (region !== 'PL') return null;
  // Lists built before titles were cleaned may still carry "(film 1997)".
  const local = cleanFilmLabel(titlePl);
  if (!local || sameTitle(local, title)) return null;
  return local;
}

const titleCollator = new Intl.Collator('en', { sensitivity: 'base' });

/**
 * Titles that say the same thing. Case, a leading article, punctuation, and
 * diacritics don't count: "The Matrix" and "Matrix", "Rashômon" and "Rashomon",
 * or a Polish line that only moves hyphens and colons.
 */
function sameTitle(a: string, b: string): boolean {
  const bare = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
      .replace(/^(?:the|a|an) /, '');
  return titleCollator.compare(bare(a), bare(b)) === 0;
}
