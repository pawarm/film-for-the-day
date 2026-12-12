import { parseWatchedDay, type WatchHistory } from '../watchHistory';
import type { DateEntry, DatesDataset } from './types';

export const BACKUP_KIND = 'film-for-the-day-backup';

export interface BackupHistory extends WatchHistory {
  /** Added to version 1 backups after the original format shipped. */
  hiddenFilms?: Record<string, string>;
}

interface Backup {
  kind: typeof BACKUP_KIND;
  version: 1;
  list: DatesDataset | null;
  history: BackupHistory;
}

/** Legacy date backups may include the old hidden flag on individual entries. */
export function cleanBackupDataset(dataset: DatesDataset): DatesDataset {
  const meta = { ...dataset.meta };
  delete meta.title;
  const titles = dataset.titles.map((film) => ({
    ...film,
    dates: film.dates.map((item: DateEntry & { hidden?: boolean }) => {
      const date = { ...item };
      delete date.hidden;
      return date;
    }),
  }));
  return { meta, titles };
}

export function makeBackup(dataset: DatesDataset | null, history: BackupHistory): Backup {
  return {
    kind: BACKUP_KIND,
    version: 1,
    list: dataset ? cleanBackupDataset(dataset) : null,
    history,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function parseFilmTitles(value: Record<string, unknown>, error: string): Record<string, string> {
  const films: Record<string, string> = Object.create(null);
  for (const [id, title] of Object.entries(value)) {
    if (!/^tt\d+$/.test(id) || typeof title !== 'string') throw new Error(error);
    films[id] = title;
  }
  return films;
}

export function parseBackup(value: unknown): Backup {
  if (!isRecord(value) || value.kind !== BACKUP_KIND || value.version !== 1) {
    throw new Error('Unsupported Film for the Day backup version.');
  }
  const list = value.list;
  if (
    list !== null &&
    (!isRecord(list) ||
      !isRecord(list.meta) ||
      !Array.isArray(list.titles) ||
      !list.titles.every(
        (film) =>
          isRecord(film) &&
          typeof film.id === 'string' &&
          typeof film.title === 'string' &&
          Array.isArray(film.dates) &&
          film.dates.every((date: unknown) => isRecord(date) && typeof date.kind === 'string')
      ))
  ) {
    throw new Error('The backup contains an invalid film list.');
  }
  const history = value.history;
  if (!isRecord(history) || !isRecord(history.seenFilms) || !isRecord(history.watchedDays)) {
    throw new Error('The backup contains invalid viewing history.');
  }
  const hidden = history.hiddenFilms;
  const hiddenError = 'The backup contains invalid hidden films.';
  if (hidden !== undefined && !isRecord(hidden)) throw new Error(hiddenError);

  const seenFilms = parseFilmTitles(history.seenFilms, 'The backup contains an invalid seen film.');
  const watchedDays: WatchHistory['watchedDays'] = Object.create(null);
  const watchedIds = new Set<string>();
  for (const [date, candidate] of Object.entries(history.watchedDays)) {
    if (!isRecord(candidate)) throw new Error('The backup contains an invalid watched day.');
    const pick = candidate.pick as { film?: { id?: string } } | undefined;
    const id = pick?.film?.id;
    const day =
      typeof id === 'string' && Object.hasOwn(seenFilms, id)
        ? parseWatchedDay(JSON.stringify(candidate), id)
        : null;
    if (!day || day.date !== date || watchedIds.has(day.pick.film.id)) {
      throw new Error('The backup contains an invalid watched day.');
    }
    watchedIds.add(day.pick.film.id);
    watchedDays[date] = day;
  }
  return {
    kind: BACKUP_KIND,
    version: 1,
    list: list as DatesDataset | null,
    history: {
      seenFilms,
      watchedDays,
      ...(hidden && { hiddenFilms: parseFilmTitles(hidden, hiddenError) }),
    },
  };
}
