import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readFilmCharts } from './collection-rankings';

const charts = readFilmCharts(fileURLToPath(new URL('../data/rankings', import.meta.url)));
if (!charts.IMDb || !charts.Letterboxd || !charts.Filmweb || !charts.TMDB) {
  throw new Error('All four ranking snapshots are required to refresh film charts.');
}
writeFileSync(
  new URL('../data/film-charts.json', import.meta.url),
  JSON.stringify(charts, null, 2) + '\n'
);
