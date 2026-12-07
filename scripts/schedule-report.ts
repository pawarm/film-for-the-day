import collectionCountries from '../data/collection-countries.json';
import sampleDates from '../lists/sample/dates.json';
import { leadOf } from '../src/cardContent';
import { addDays, type CalDate } from '../src/engine/calendar';
import { isPrimaryDate } from '../src/engine/judgment';
import { collect } from '../src/engine/pick';
import { HOME_REGION_OPTIONS, type HomeRegion } from '../src/engine/region';
import { hasDayOccasion } from '../src/engine/scoring';
import { withCurrentCalendarNames } from '../src/engine/themed';
import { withoutSeries } from '../src/engine/titleTypes';
import type { PickResult, TitleRecord } from '../src/engine/types';

const BASELINE_YEAR = 2026;
const DIRECTOR_WINDOW_DAYS = 7;
const countriesByFilm: Readonly<Record<string, readonly string[] | undefined>> =
  collectionCountries;

interface DailyPick {
  date: CalDate;
  pick: PickResult | null;
}

function pickYear(films: TitleRecord[], year: number, region: HomeRegion): DailyPick[] {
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

function reasonStrength({ film, reasons }: PickResult): 'strong' | 'weak' | 'nearby' | 'wildcard' {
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

function monthDay(date: CalDate): number {
  return date.month * 100 + date.day;
}

function countLabels(counts: Map<string, number>, labels: readonly string[]): void {
  for (const label of new Set(labels)) {
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
}

function formatCounts(counts: Map<string, number>, limit = counts.size): string {
  return (
    [...counts]
      .sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b, 'en'))
      .slice(0, limit)
      .map(([label, count]) => `${label} (${count})`)
      .join(', ') || 'none'
  );
}

function printSummary(days: DailyPick[], previousYear: DailyPick[]): void {
  const previousByDate = new Map(previousYear.map(({ date, pick }) => [monthDay(date), pick]));
  const showings = new Map<string, { film: TitleRecord; count: number; latestDay: number }>();
  const decades = new Map<string, number>();
  const countries = new Map<string, number>();
  const genres = new Map<string, number>();
  const strengths = { strong: 0, weak: 0, nearby: 0, wildcard: 0 };
  let emptyDays = 0;
  let comparableDates = 0;
  let sameDateRepeats = 0;
  let shortestGap = Infinity;
  let directorRepeatPairs = 0;
  let ratingTotal = 0;
  let ratedShowings = 0;

  for (const [index, { date, pick }] of days.entries()) {
    const dateKey = monthDay(date);
    if (previousByDate.has(dateKey)) comparableDates++;
    if (!pick) {
      emptyDays++;
      continue;
    }

    const { film } = pick;
    if (previousByDate.get(dateKey)?.film.id === film.id) sameDateRepeats++;
    strengths[reasonStrength(pick)]++;

    const previousShowing = showings.get(film.id);
    if (previousShowing) shortestGap = Math.min(shortestGap, index - previousShowing.latestDay);
    showings.set(film.id, { film, count: (previousShowing?.count ?? 0) + 1, latestDay: index });

    countLabels(decades, [film.year ? `${Math.floor(film.year / 10) * 10}s` : 'Unknown']);
    countLabels(countries, countriesByFilm[film.id] ?? ['Unknown']);
    countLabels(genres, film.genres?.length ? film.genres : ['Unknown']);
    if (film.imdb_rating != null) {
      ratingTotal += film.imdb_rating;
      ratedShowings++;
    }

    const directors = new Set(film.directors);
    for (const earlier of days.slice(Math.max(0, index - DIRECTOR_WINDOW_DAYS), index)) {
      if (earlier.pick?.film.directors?.some((director) => directors.has(director))) {
        directorRepeatPairs++;
      }
    }
  }

  const mostRepeated = [...showings.values()]
    .filter(({ count }) => count > 1)
    .sort((a, b) => b.count - a.count || a.film.title.localeCompare(b.film.title, 'en'))
    .slice(0, 5)
    .map(({ film, count }) => `${film.title} (${film.year ?? film.id}, ${count} showings)`)
    .join(', ');
  const averageRating = ratedShowings ? `${(ratingTotal / ratedShowings).toFixed(2)}/10` : 'n/a';
  const unknownGenres = genres.get('Unknown') ?? 0;
  genres.delete('Unknown');

  console.log(`  Days without a film of their own: ${emptyDays}/${days.length}`);
  console.log(`  Different films: ${showings.size} in ${days.length - emptyDays} showings`);
  console.log(`  Most repeated films: ${mostRepeated || 'none'}`);
  console.log(
    `  Shortest gap between showings of the same film: ${Number.isFinite(shortestGap) ? `${shortestGap} day(s)` : 'none'}`
  );
  console.log(
    `  Same film on the same calendar date as last year: ${sameDateRepeats}/${comparableDates}`
  );
  console.log(
    `  Reasons: ${strengths.strong} strong, ${strengths.weak} weak, ${strengths.nearby} nearby, ${strengths.wildcard} wildcard`
  );
  console.log(
    `  Same director within ${DIRECTOR_WINDOW_DAYS} days: ${directorRepeatPairs} pairs of showings`
  );
  console.log(
    `  Average IMDb rating: ${averageRating} (${ratedShowings}/${days.length - emptyDays} showings rated)`
  );
  console.log(`  Decades: ${formatCounts(decades)}`);
  console.log(`  Countries of origin: ${formatCounts(countries)}`);
  console.log(
    `  Genres: ${genres.size} distinct, ${unknownGenres} showings with no genre. Most common: ${formatCounts(genres, 8)}`
  );
}

const [yearArg, ...extraArgs] = process.argv.slice(2);
if (extraArgs.length || (yearArg !== undefined && !/^[1-9]\d{3}$/.test(yearArg))) {
  console.error('Usage: npm run report:schedule -- [four-digit year]');
  process.exitCode = 1;
} else {
  const year = yearArg === undefined ? BASELINE_YEAR : Number(yearArg);
  const films = withCurrentCalendarNames(withoutSeries(sampleDates.titles as TitleRecord[]).films);
  console.log(`Collection schedule report for ${year} (current picker, ${films.length} films)`);
  console.log(`Same-date comparison uses the current picker for ${year - 1}.`);
  for (const { id, label } of HOME_REGION_OPTIONS) {
    console.log(`\n${label} (${id})`);
    printSummary(pickYear(films, year, id), pickYear(films, year - 1, id));
  }
}
