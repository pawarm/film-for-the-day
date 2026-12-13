import type { DateEntry, ParsedIsoDate } from './types';

/** Small helpers shared by the parts of a build that turn facts into dates. */

export function mmdd(month?: number | null, day?: number | null): string | null {
  if (!month || !day) return null;
  return `${String(Math.trunc(month)).padStart(2, '0')}-${String(Math.trunc(day)).padStart(2, '0')}`;
}

export function isDay(
  dt?: ParsedIsoDate | null,
  precision?: number | null
): dt is ParsedIsoDate & { month: number; day: number } {
  if (!dt || !dt.month || !dt.day) return false;
  if (precision !== null && precision !== undefined && precision < 11) return false;
  return true;
}

/** Sorts dates by day: 2023-12-01 before 2023-12-07. */
export function dayOrder(d: {
  year?: number | null;
  month?: number | null;
  day?: number | null;
}): number {
  return (d.year ?? 0) * 10000 + (d.month ?? 0) * 100 + (d.day ?? 0);
}

export function addDate(dates: DateEntry[], item: DateEntry): void {
  const key = `${item.date ?? ''}|${item.year ?? ''}|${item.kind}|${item.person ?? ''}|${item.holiday_name ?? ''}`;
  for (const existing of dates) {
    const ekey = `${existing.date ?? ''}|${existing.year ?? ''}|${existing.kind}|${existing.person ?? ''}|${existing.holiday_name ?? ''}`;
    if (ekey === key) return;
  }
  dates.push(item);
}
