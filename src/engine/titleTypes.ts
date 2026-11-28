/**
 * The app is for films: TV series, miniseries and episodes are left out of every
 * list, whether the import says so (IMDb's Title Type) or Wikidata does.
 * TV movies and TV specials count as films.
 */
const SERIES_TYPES = new Set(['tvSeries', 'tvMiniSeries', 'tvEpisode']);

/** Whether a title type (as stored on a title) is a series or an episode. */
export function isSeriesType(type: string | null | undefined): boolean {
  return Boolean(type && SERIES_TYPES.has(type));
}

/** The titles that are films, and how many series were left out. */
export function withoutSeries<T extends { type?: string | null }>(
  titles: T[]
): { films: T[]; skipped: number } {
  const films = titles.filter((t) => !isSeriesType(t.type));
  return { films, skipped: titles.length - films.length };
}
