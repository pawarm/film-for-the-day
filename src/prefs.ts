/**
 * Small choices kept in this browser, each under `fftd.<key>` in localStorage.
 * Where storage is blocked (private mode, say), reads give null and a choice
 * lasts for this visit only.
 */
export type PrefKey =
  | 'homeRegion'
  | 'theme'
  | 'filmSort'
  | 'showExtras'
  /** The list last chosen, from when a browser could hold several: picks which one stays. */
  | 'activeList';

const storageKey = (key: PrefKey) => `fftd.${key}`;

export function readPref(key: PrefKey): string | null {
  try {
    return localStorage.getItem(storageKey(key));
  } catch {
    return null;
  }
}

/** Saves a choice; null forgets it. */
export function writePref(key: PrefKey, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(storageKey(key));
    else localStorage.setItem(storageKey(key), value);
  } catch {
    // storage blocked: the choice lasts for this visit only
  }
}
