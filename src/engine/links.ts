import type { HomeRegion } from './region';
import type { TitleRecord } from './types';

export interface FilmLink {
  label: 'IMDb' | 'Letterboxd' | 'TMDB' | 'Filmweb' | 'Wikipedia';
  href: string;
}

export type FilmCharts = Partial<
  Record<FilmLink['label'], { name: string; date: string; ranks: Record<string, number> }>
>;

/**
 * Where to read more about a film, in the order shown: IMDb and Letterboxd
 * always (both open from the IMDb id), then TMDB, Filmweb for a Polish home,
 * and Wikipedia in the home's language, or in English when that has no article.
 */
export function filmLinks(
  film: Pick<TitleRecord, 'id' | 'links'>,
  homeRegion: HomeRegion
): FilmLink[] {
  const links = film.links || {};
  const out: FilmLink[] = [
    { label: 'IMDb', href: `https://www.imdb.com/title/${film.id}/` },
    { label: 'Letterboxd', href: `https://letterboxd.com/imdb/${film.id}/` },
  ];
  if (links.tmdb) out.push({ label: 'TMDB', href: links.tmdb });
  if (homeRegion === 'PL' && links.filmweb) out.push({ label: 'Filmweb', href: links.filmweb });
  const wiki = homeRegion === 'PL' ? links.wikipedia_pl || links.wikipedia_en : links.wikipedia_en;
  if (wiki) out.push({ label: 'Wikipedia', href: wiki });
  return out;
}

/** The links on the title card. Wikipedia stays on the film's page. */
export function cardLinks(
  film: Pick<TitleRecord, 'id' | 'links'>,
  homeRegion: HomeRegion
): FilmLink[] {
  return filmLinks(film, homeRegion).filter((link) => link.label !== 'Wikipedia');
}
