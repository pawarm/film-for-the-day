import { formatIsoDate, parseMmdd, type CalDate } from '../src/engine/calendar';
import { isReleaseKind } from '../src/engine/region';
import type { TitleRecord } from '../src/engine/types';

export function isFeatureFilm(
  film: Pick<TitleRecord, 'type' | 'genres'>,
  runtimeMinutes: number
): boolean {
  return (
    film.type === 'movie' &&
    runtimeMinutes > 40 &&
    !(film.genres ?? []).some((genre) => /documentary|concert film|short film/i.test(genre))
  );
}

/** When only a release year is known, wait until the entire year clears the cutoff. */
export function isReleasedAtLeastAYearAgo(film: TitleRecord, buildDate: CalDate): boolean {
  const year = film.year;
  if (!year || year >= buildDate.year) return false;
  if (year < buildDate.year - 1) return true;
  const releaseDates = film.dates.flatMap((entry) => {
    if (entry.year !== year || !isReleaseKind(entry.kind)) return [];
    const [month, day] = parseMmdd(entry.date);
    return month && day ? [formatIsoDate({ year, month, day })] : [];
  });
  const cutoff = formatIsoDate({ ...buildDate, year: buildDate.year - 1 });
  return (releaseDates.sort()[0] ?? `${year}-12-31`) <= cutoff;
}
