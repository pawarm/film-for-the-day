import { mergeWatchHistory } from '../prefs';
import type { WatchHistory } from '../watchHistory';
import type { CollectionPicks } from './collectionSchedule';
import { LABELS_VERSION } from './labelsVersion';
import type { DatesDataset, FilmCacheRecord, ImportedTitle, PersonCacheRecord } from './types';

export interface StoredList {
  /** The key: lowercase letters, digits, - and _, as used in links. */
  name: string;
  titles: ImportedTitle[];
  dataset: DatesDataset | null;
  source?: Record<string, unknown>;
  updatedAt: string;
  isBuiltin?: boolean;
  /** The collection only: each home's picks, worked out when the app was built. */
  schedulePicks?: CollectionPicks;
}

const DB_NAME = import.meta.env.MODE === 'pages-preview' ? 'fftd_dev_db_v1' : 'fftd_db_v1';
const DB_VERSION = 1;
const STORE_LISTS = 'lists';
const STORE_CACHE = 'cache';
let clearedLegacyEdits = false;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_LISTS)) {
        db.createObjectStore(STORE_LISTS, { keyPath: 'name' });
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      if (!clearedLegacyEdits) {
        // The overlay shares a store with the cache, so no schema upgrade is needed.
        const cleanup = db.transaction(STORE_CACHE, 'readwrite');
        cleanup
          .objectStore(STORE_CACHE)
          .delete(IDBKeyRange.bound('dateEdits:', 'dateEdits:\uffff'));
        clearedLegacyEdits = true;
        cleanup.onabort = () => {
          clearedLegacyEdits = false;
        };
      }
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  if (!hasIndexedDb()) return undefined;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    tx.oncomplete = tx.onabort = () => db.close();
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  if (!hasIndexedDb()) return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    tx.oncomplete = tx.onabort = () => db.close();
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: string, value: T, key?: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req =
      key !== undefined
        ? tx.objectStore(storeName).put(value, key)
        : tx.objectStore(storeName).put(value);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? req.error);
    };
  });
}

const BARE_QID_RE = /^Q\d+$/;

/**
 * Drops cache entries fetched before "mul" labels were read: films (their titles
 * and credit names may be wrong) and people whose name is a bare Q-id. The next
 * build fetches them again.
 */
export function dropStaleLabels(
  films: Record<string, FilmCacheRecord>,
  people: Record<string, PersonCacheRecord>,
  version: number
): { films: Record<string, FilmCacheRecord>; people: Record<string, PersonCacheRecord> } {
  const freshFilms = Object.fromEntries(
    Object.entries(films).filter(([, rec]) => (rec.labels_version ?? 0) >= version)
  );
  const freshPeople = Object.fromEntries(
    Object.entries(people).filter(([, rec]) => !(rec.name && BARE_QID_RE.test(rec.name)))
  );
  return { films: freshFilms, people: freshPeople };
}

export class SharedCache {
  films: Record<string, FilmCacheRecord> = {};
  people: Record<string, PersonCacheRecord> = {};
  resolve: Record<string, string> = {};

  static async load(): Promise<SharedCache> {
    const c = new SharedCache();
    try {
      const [films, people, resolve] = await Promise.all([
        idbGet<Record<string, FilmCacheRecord>>(STORE_CACHE, 'films'),
        idbGet<Record<string, PersonCacheRecord>>(STORE_CACHE, 'people'),
        idbGet<Record<string, string>>(STORE_CACHE, 'resolve'),
      ]);
      const fresh = dropStaleLabels(films || {}, people || {}, LABELS_VERSION);
      c.films = fresh.films;
      c.people = fresh.people;
      if (resolve) c.resolve = resolve;
    } catch {
      // fallback to empty in-memory cache
    }
    return c;
  }

  async save(): Promise<void> {
    try {
      await Promise.all([
        idbPut(STORE_CACHE, this.films, 'films'),
        idbPut(STORE_CACHE, this.people, 'people'),
        idbPut(STORE_CACHE, this.resolve, 'resolve'),
      ]);
    } catch {
      // ignore in environments without IDB
    }
  }

  async clear(): Promise<void> {
    this.films = {};
    this.people = {};
    this.resolve = {};
    await this.save();
  }

  personByNconst(nconst: string): PersonCacheRecord | null {
    if (this.people[nconst]) return this.people[nconst];
    for (const rec of Object.values(this.people)) {
      if (rec.nconst === nconst) return rec;
    }
    return null;
  }

  resolveTitle(title: string, year?: number | null): string | null {
    const k = SharedCache.resolveKey(title, year);
    return this.resolve[k] || null;
  }

  rememberTitle(title: string, year: number | null | undefined, tt: string): void {
    this.resolve[SharedCache.resolveKey(title, year)] = tt;
  }

  static resolveKey(title: string, year?: number | null): string {
    const norm = (title || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return year ? `${norm}|${year}` : norm;
  }
}

/** Internal key for new personal imports. Legacy keys still identify previously imported lists. */
export const DEFAULT_LIST_KEY = 'watchlist';
export const YOUR_LIST_LABEL = 'Your list';
export const COLLECTION_NAME = 'Film for the Day collection';

/** The original collection key is kept for old links. */
export const COLLECTION_LIST_KEY = 'sample';

/** On screen until IndexedDB (and the collection JSON, if needed) have loaded. */
export function emptyBuiltinCollection(): StoredList {
  return {
    name: COLLECTION_LIST_KEY,
    titles: [],
    dataset: null,
    source: { kind: 'collection' },
    updatedAt: '',
    isBuiltin: true,
  };
}

function builtinCollectionFrom(
  collectionDatesJson: unknown,
  collectionTitlesJson: unknown,
  schedulePicks: CollectionPicks
): StoredList {
  const dataset = collectionDatesJson as DatesDataset;
  const rawTitles = (collectionTitlesJson as { titles?: ImportedTitle[] }).titles || [];
  return {
    name: COLLECTION_LIST_KEY,
    titles: rawTitles,
    dataset,
    source: { kind: 'collection' },
    updatedAt: dataset.meta?.built_at || '2026-11-27',
    isBuiltin: true,
    schedulePicks,
  };
}

let builtinCollection: StoredList | null = null;
let builtinCollectionLoading: Promise<StoredList> | null = null;

/**
 * The bundled collection. Loaded on demand so its JSON stays out of the
 * first JS chunk — the card already waits for IndexedDB before naming a film.
 */
export async function loadBuiltinCollection(): Promise<StoredList> {
  if (builtinCollection) return builtinCollection;
  builtinCollectionLoading ??= Promise.all([
    import('../../lists/collection/dates.json'),
    import('../../lists/collection/titles.json'),
    import('virtual:collection-picks'),
  ]).then(([dates, titles, picks]) => {
    builtinCollection = builtinCollectionFrom(dates.default, titles.default, picks.default);
    return builtinCollection;
  });
  return builtinCollectionLoading;
}

/** The latest-built of the stored lists, preferring `remembered` (from before one list per browser). */
export function pickYourList(stored: StoredList[], remembered: string | null): StoredList | null {
  const yours = stored.filter((l) => l.name !== COLLECTION_LIST_KEY && !l.isBuiltin);
  if (yours.length === 0) return null;
  const chosen = remembered ? yours.find((l) => l.name === remembered) : undefined;
  if (chosen) return chosen;
  return [...yours].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
}

/**
 * Your list, or null while you're on the collection. A browser holds one list; one
 * saved before that may have more, so `remembered` (the one last in use) wins.
 */
export async function loadYourList(remembered: string | null = null): Promise<StoredList | null> {
  try {
    return pickYourList(await idbGetAll<StoredList>(STORE_LISTS), remembered);
  } catch {
    return null;
  }
}

const LIST_REVISION_KEY = 'yourListRevision';

export async function readYourListRevision(): Promise<number> {
  return (await idbGet<number>(STORE_CACHE, LIST_REVISION_KEY)) ?? 0;
}

export class ListChangedError extends Error {}

/** Saves your list in place of any other. */
export function saveYourList(
  list: StoredList,
  expectedRevision?: number,
  restoreHistory?: WatchHistory
): Promise<void> {
  const saved: StoredList & { title?: string } = { ...list };
  delete saved.title;
  return writeYourList(saved, expectedRevision, restoreHistory);
}

async function writeYourList(
  list: StoredList | null,
  expectedRevision?: number,
  restoreHistory?: WatchHistory
): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_LISTS, STORE_CACHE], 'readwrite');
      const lists = tx.objectStore(STORE_LISTS);
      const cache = tx.objectStore(STORE_CACHE);
      let conflict = false;
      tx.oncomplete = () => resolve();
      let rollbackHistory: (() => void) | undefined;
      let restoreError: unknown;
      tx.onabort = () => {
        rollbackHistory?.();
        reject(conflict ? new ListChangedError() : (restoreError ?? tx.error));
      };

      const keys = lists.getAllKeys();
      // Check and advance the revision in the same transaction as the list write.
      const revision = cache.get(LIST_REVISION_KEY);
      revision.onsuccess = () => {
        const current = revision.result ?? 0;
        if (expectedRevision !== undefined && expectedRevision !== current) {
          conflict = true;
          tx.abort();
          return;
        }
        try {
          if (restoreHistory) rollbackHistory = mergeWatchHistory(restoreHistory);
          cache.put(current + 1, LIST_REVISION_KEY);
          if (list) lists.put(list);
          for (const key of keys.result) if (key !== list?.name) lists.delete(key);
        } catch (error) {
          restoreError = error;
          tx.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}

/** Forgets your list: the collection shows again. */
export function clearYourList(): Promise<void> {
  return writeYourList(null);
}
