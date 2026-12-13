import { leadOf } from '../src/cardContent';
import {
  addDays,
  formatIsoDate,
  holidayOn,
  nextFriday13th,
  parseMmdd,
  type CalDate,
} from '../src/engine/calendar';
import { isPrimaryDate } from '../src/engine/judgment';
import { collect } from '../src/engine/pick';
import type { HomeRegion } from '../src/engine/region';
import type { createSchedule } from '../src/engine/schedule';
import { hasDayOccasion } from '../src/engine/scoring';
import { loadDefaultCalendar } from '../src/engine/themed';
import type { PickResult, ThemedDay, TitleRecord } from '../src/engine/types';

export interface DailyPick {
  date: CalDate;
  pick: PickResult | null;
}

export function scheduledYear(
  schedule: ReturnType<typeof createSchedule>,
  year: number
): DailyPick[] {
  const entries = schedule(year);
  const days: DailyPick[] = [];
  for (
    let date: CalDate = { year, month: 1, day: 1 };
    date.year === year;
    date = addDays(date, 1)
  ) {
    days.push({ date, pick: entries.get(formatIsoDate(date))?.pick ?? null });
  }
  return days;
}

export function pickYear(films: TitleRecord[], year: number, region: HomeRegion): DailyPick[] {
  const days: DailyPick[] = [];
  for (
    let date: CalDate = { year, month: 1, day: 1 };
    date.year === year;
    date = addDays(date, 1)
  ) {
    days.push({ date, pick: leadOf(collect(films, date, undefined, region)) });
  }
  return days;
}

export function reasonStrength({
  film,
  reasons,
}: PickResult): 'strong' | 'weak' | 'nearby' | 'wildcard' {
  if (reasons.length === 0) return 'wildcard';
  const exact = reasons.filter((reason) => reason.delta === 0);
  if (exact.length === 0) return 'nearby';
  const strong =
    hasDayOccasion(exact) ||
    exact.some((reason) => {
      if (reason.kind === 'thematic') return false;
      if (isPrimaryDate(reason, film)) return true;
      return (
        (reason.kind === 'birth' || reason.kind === 'death') &&
        !!reason.person &&
        (reason.role === 'writer' || reason.role === 'composer')
      );
    });
  return strong ? 'strong' : 'weak';
}

/** The themed days a home sees in a year, by the day they fall on ("2027-12-25"). */
export function themedDaysIn(year: number, region: HomeRegion): Map<string, ThemedDay> {
  const out = new Map<string, ThemedDay>();
  for (const t of loadDefaultCalendar()) {
    if (!t.regions?.some((r) => r === '*' || r === region)) continue;
    if (t.holiday_name === 'friday_13th') {
      for (
        let date = nextFriday13th({ year, month: 1, day: 1 });
        date.year === year;
        date = nextFriday13th(addDays(date, 1))
      ) {
        out.set(formatIsoDate(date), t);
      }
      continue;
    }
    let date: CalDate | null = null;
    if (t.holiday_name) date = holidayOn(t.holiday_name, year);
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
  year: number,
  region: HomeRegion,
  themedOn: Map<string, ThemedDay> = themedDaysIn(year, region)
): Coverage {
  const strong = new Set<string>();
  const themed = new Set<string>();
  for (let d: CalDate = { year, month: 1, day: 1 }; d.year === year; d = addDays(d, 1)) {
    const [pick] = collect([rec], d, 0, region);
    if (!pick || reasonStrength(pick) !== 'strong') continue;
    const iso = formatIsoDate(d);
    strong.add(iso);
    if (themedOn.has(iso) && hasDayOccasion(pick.reasons)) themed.add(iso);
  }
  return { strong, themed };
}
