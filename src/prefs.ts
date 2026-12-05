/**
 * Small choices kept in this browser. The Pages preview has its own keys.
 * Where storage is blocked (private mode, say), reads give null and a choice
 * lasts for this visit only.
 */
export type PrefKey =
  | 'homeRegion'
  | 'theme'
  | 'filmSort'
  | 'showExtras'
  | 'includeSample'
  | 'revealedDay'
  | `seenFilm.${string}`
  /** The list last chosen, from when a browser could hold several: picks which one stays. */
  | 'activeList';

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

/** Each film has its own key, so edits in separate tabs cannot replace other films. */
export function readSeenFilms(): Record<string, string> {
  const films: Record<string, string> = Object.create(null);
  try {
    const seenPrefix = storageKey('seenFilm.');
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(seenPrefix)) continue;
      const id = key.slice(seenPrefix.length);
      const title = localStorage.getItem(key);
      if (id && title !== null) films[id] = title || id;
    }
  } catch {
    // Storage may be unavailable. The current visit can still remember films.
  }
  return films;
}
