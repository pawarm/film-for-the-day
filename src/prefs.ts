import type { BackupHistory } from './engine/backup';
import { parseWatchedDay, type WatchHistory } from './watchHistory';

/**
 * Small choices kept in this browser. The Pages preview has its own keys.
 * Where storage is blocked (private mode, say), reads give null and a choice
 * lasts for this visit only.
 */
export type PrefKey =
  | 'homeRegion'
  | 'theme'
  | 'filmSort'
  /** Persisted key for the collection fallback preference. */
  | 'includeSample'
  | 'revealedDay'
  | 'openedFilm'
  | 'firstVisit'
  | 'welcomeComplete'
  | `seenFilm.${string}`
  | `suggestionFeedback.${string}`
  /** The list last chosen, from when a browser could hold several: picks which one stays. */
  | 'activeList'
  /** Not a choice: your list's recent schedule picks, so a visit need not build every year. */
  | 'schedulePicks';

const prefix = import.meta.env.MODE === 'pages-preview' ? 'fftd-dev' : 'fftd';
const storageKey = (key: PrefKey) => `${prefix}.${key}`;

export function readPref(key: PrefKey): string | null {
  try {
    return localStorage.getItem(storageKey(key));
  } catch {
    return null;
  }
}

/** Saves a choice; null forgets it. Returns false when storage is blocked. */
export function writePref(key: PrefKey, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(storageKey(key));
    else localStorage.setItem(storageKey(key), value);
    return true;
  } catch {
    // storage blocked: the choice lasts for this visit only
    return false;
  }
}

type FeedbackChoice = 'liked' | 'dismissed';
export interface SuggestionFeedback {
  title: string;
  choice: FeedbackChoice;
}

export function readSuggestionFeedback(): Record<string, SuggestionFeedback> {
  const feedback: Record<string, SuggestionFeedback> = Object.create(null);
  const feedbackPrefix = storageKey('suggestionFeedback.');
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(feedbackPrefix)) continue;
      const id = key.slice(feedbackPrefix.length);
      try {
        const entry = JSON.parse(localStorage.getItem(key) ?? 'null');
        if (
          id &&
          typeof entry?.title === 'string' &&
          (entry.choice === 'liked' || entry.choice === 'dismissed')
        ) {
          feedback[id] = entry;
        }
      } catch {
        // Ignore an invalid entry without losing the rest of the list.
      }
    }
  } catch {
    // Feedback can still be used during this visit if storage is unavailable.
  }
  return feedback;
}

/** Each film has its own key, so edits in separate tabs cannot replace other films. */
export function readWatchHistory(): WatchHistory {
  const films: Record<string, string> = Object.create(null);
  const watchedDays: WatchHistory['watchedDays'] = Object.create(null);
  try {
    const seenPrefix = storageKey('seenFilm.');
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(seenPrefix)) continue;
      const id = key.slice(seenPrefix.length);
      const raw = localStorage.getItem(key);
      if (!id || raw === null) continue;
      const completed = parseWatchedDay(raw, id);
      films[id] = completed ? completed.pick.film.title || id : raw || id;
      if (!completed) continue;
      const previous = watchedDays[completed.date];
      // Concurrent screenings in separate tabs resolve to the latest one.
      if (
        !previous ||
        completed.watchedAt > previous.watchedAt ||
        (completed.watchedAt === previous.watchedAt && id > previous.pick.film.id)
      ) {
        watchedDays[completed.date] = completed;
      }
    }
  } catch {
    // Storage may be unavailable. The current visit can still remember films.
  }
  return { seenFilms: films, watchedDays };
}

export function readSeenFilms(): Record<string, string> {
  return readWatchHistory().seenFilms;
}

/** Restore adds history, keeping newer screenings and existing local feedback. */
export function mergeBackupHistory(history: BackupHistory): () => void {
  const changes = new Map<PrefKey, { before: string | null; after: string }>();
  const watched = new Map(Object.values(history.watchedDays).map((day) => [day.pick.film.id, day]));
  const rollback = () => {
    for (const [key, { before, after }] of changes) {
      if (readPref(key) === after) writePref(key, before);
    }
  };
  const save = (key: PrefKey, before: string | null, after: string) => {
    if (after === before) return;
    if (!writePref(key, after)) {
      rollback();
      throw new Error('Backup history could not be saved.');
    }
    changes.set(key, { before, after });
  };
  for (const [id, title] of Object.entries(history.seenFilms)) {
    const key = `seenFilm.${id}` as const;
    const before = readPref(key);
    const saved = before ? parseWatchedDay(before, id) : null;
    const incoming = watched.get(id);
    const after =
      incoming && (!saved || incoming.watchedAt > saved.watchedAt)
        ? JSON.stringify(incoming)
        : (before ?? title);
    save(key, before, after);
  }
  for (const [id, title] of Object.entries(history.hiddenFilms ?? {})) {
    const key = `suggestionFeedback.${id}` as const;
    if (readPref(key) !== null) continue;
    save(key, null, JSON.stringify({ title, choice: 'dismissed' } satisfies SuggestionFeedback));
  }
  return rollback;
}
