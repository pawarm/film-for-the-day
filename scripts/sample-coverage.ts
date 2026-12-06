/**
 * How well a list covers the year with strong reasons: the measure the sample
 * is chosen by (suggest-sample.ts) and held to (sampleList.test.ts).
 *
 * A strong reason is a premiere, a story or historical date, a themed day, or
 * the birth or death of a key person: one of the first two directors or the
 * top three actors. Crew birthdays are true but make a weak first impression,
 * and a film with a dozen directors (Fantasia) shouldn't count a dozen times.
 */
import {
  addDays,
  formatIsoDate,
  holidayOn,
  nextFriday13th,
  parseMmdd,
  type CalDate,
} from '../src/engine/calendar';
import { collect } from '../src/engine/pick';
import { dateVisibleInRegion, type HomeRegion } from '../src/engine/region';
import { loadDefaultCalendar } from '../src/engine/themed';
import type { ScoredReason, ThemedDay, TitleRecord } from '../src/engine/types';

const STRONG_KINDS = new Set([
  'premiere',
  'release_pl',
  'release_us',
  'release_gb',
  'story',
  'event',
  'thematic',
  'holiday',
]);

/** Directors and actors whose birth or death counts as a strong reason. */
const KEY_DIRECTORS = 2;
const KEY_ACTORS = 3;

export function keyPeople(directors: readonly string[], cast: readonly string[]): Set<string> {
  return new Set([...directors.slice(0, KEY_DIRECTORS), ...cast.slice(0, KEY_ACTORS)]);
}

function isStrong(r: ScoredReason, key: ReadonlySet<string>): boolean {
  if (STRONG_KINDS.has(r.kind)) return true;
  return (r.kind === 'birth' || r.kind === 'death') && !!r.person && key.has(r.person);
}

/** The themed days a home sees in a year, by the day they fall on ("2027-12-25"). */
export function themedDaysIn(year: number, region: HomeRegion): Map<string, ThemedDay> {
  const out = new Map<string, ThemedDay>();
  for (const t of loadDefaultCalendar()) {
    if (!t.regions?.some((r) => r === '*' || r === region)) continue;
    let date: CalDate | null = null;
    if (t.holiday_name === 'friday_13th') date = nextFriday13th({ year, month: 1, day: 1 });
    else if (t.holiday_name) date = holidayOn(t.holiday_name, year);
    else {
      const [m, d] = parseMmdd(t.date);
      if (m && d) date = { year, month: m, day: d };
    }
    if (date && date.year === year) out.set(formatIsoDate(date), t);
  }
  return out;
}

export interface Coverage {
  /** Days with a strong reason. */
  strong: Set<string>;
  /** Themed days with a film for them. */
  themed: Set<string>;
}

/** The days in `year` one film has a strong reason on, for a home in `region`. */
export function filmCoverage(
  rec: TitleRecord,
  key: ReadonlySet<string>,
  year: number,
  region: HomeRegion,
  themedOn: Map<string, ThemedDay> = themedDaysIn(year, region)
): Coverage {
  const strong = new Set<string>();
  const themed = new Set<string>();
  const visible = { ...rec, dates: rec.dates.filter((d) => dateVisibleInRegion(d, region)) };
  for (let d: CalDate = { year, month: 1, day: 1 }; d.year === year; d = addDays(d, 1)) {
    const [pick] = collect([visible], d, 0, region);
    if (!pick) continue;
    const good = pick.reasons.filter((r) => isStrong(r, key));
    if (good.length === 0) continue;
    const iso = formatIsoDate(d);
    strong.add(iso);
    if (themedOn.has(iso) && good.some((r) => r.kind === 'thematic' || r.kind === 'holiday'))
      themed.add(iso);
  }
  return { strong, themed };
}

/** The same for a whole built list, whose records name their directors and cast in order. */
export function listCoverage(records: TitleRecord[], year: number, region: HomeRegion): Coverage {
  const themedOn = themedDaysIn(year, region);
  const strong = new Set<string>();
  const themed = new Set<string>();
  for (const rec of records) {
    const c = filmCoverage(
      rec,
      keyPeople(rec.directors ?? [], rec.cast ?? []),
      year,
      region,
      themedOn
    );
    c.strong.forEach((d) => strong.add(d));
    c.themed.forEach((d) => themed.add(d));
  }
  return { strong, themed };
}
