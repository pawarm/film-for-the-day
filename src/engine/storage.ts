import type { ListDateEdits } from './dateEdits';
import { LABELS_VERSION } from './labelsVersion';
import type {
  DatesDataset,
  FilmCacheRecord,
  ImportedTitle,
  PersonCacheRecord,
} from './types';

export interface StoredList {
  /** The key: lowercase letters, digits, - and _, as used in links. */
  name: string;
  /** The name as typed ("Oscar winners"), when it differs from the key. */
  title?: string;
  titles: ImportedTitle[];
  dataset: DatesDataset | null;
  source?: Record<string, unknown>;
  updatedAt: string;
  isBuiltin?: boolean;
}

const DB_NAME = import.meta.env.MODE === 'pages-preview' ? 'fftd_dev_db_v1' : 'fftd_db_v1';
const DB_VERSION = 1;
const STORE_LISTS = 'lists';
const STORE_CACHE = 'cache';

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
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  if (!hasIndexedDb()) return undefined;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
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
    const req = key !== undefined
      ? tx.objectStore(storeName).put(value, key)
      : tx.objectStore(storeName).put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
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

/** Key stored for a list that was saved under the suggested name. */
export const DEFAULT_LIST_KEY = 'watchlist';
/** Shown for that key when the list has no name of its own. */
export const DEFAULT_LIST_NAME = 'Watchlist';

export const COLLECTION_NAME = 'Film for the Day collection';

/**
 * A list's name as shown: the collection name for the bundled one, yours as you typed
 * it. The suggested list has no name of its own, so it reads "Watchlist". A
 * name already stored on the list is left as it was.
 */
export function listDisplayName(list: Pick<StoredList, 'name' | 'title' | 'isBuiltin'>): string {
  if (list.isBuiltin) return COLLECTION_NAME;
  const title = list.title?.trim();
  if (title) return title;
  if (list.name === DEFAULT_LIST_KEY) return DEFAULT_LIST_NAME;
  return list.name;
}

const LIST_TITLE_MAX = 80;

/** The name as it will be shown: trimmed, single spaces, at most 80 characters. */
export function normalizeListTitle(typed: string): string {
  return typed.trim().replace(/\s+/g, ' ').slice(0, LIST_TITLE_MAX);
}

/**
 * The same list, named as typed. The key stays put, so a shared link and the
 * list's hidden dates still find it.
 */
export function withListTitle(list: StoredList, typed: string): StoredList {
  const title = normalizeListTitle(typed);
  if (!title) return list;
  const next: StoredList = { ...list };
  if (title === list.name) delete next.title;
  else next.title = title;
  return next;
}

/** The bundled list's key; a list of yours never uses it. */
export const SAMPLE_LIST_NAME = 'sample';

/** On screen until IndexedDB (and the sample JSON, if needed) have loaded. */
export function emptyBuiltinSample(): StoredList {
  return {
    name: SAMPLE_LIST_NAME,
    titles: [],
    dataset: null,
    source: { kind: 'letterboxd_csv', file: 'samples/letterboxd_sample.csv' },
    updatedAt: '',
    isBuiltin: true,
  };
}

function builtinSampleFrom(
  sampleDatesJson: unknown,
  sampleTitlesJson: unknown
): StoredList {
  const dataset = sampleDatesJson as DatesDataset;
  const rawTitles = (sampleTitlesJson as { titles?: ImportedTitle[] }).titles || [];
  return {
    name: SAMPLE_LIST_NAME,
    titles: rawTitles,
    dataset,
    source: { kind: 'letterboxd_csv', file: 'samples/letterboxd_sample.csv' },
    updatedAt: dataset.meta?.built_at || '2026-11-27',
    isBuiltin: true,
  };
}

let builtinSample: StoredList | null = null;
let builtinSampleLoading: Promise<StoredList> | null = null;

/**
 * The bundled sample list. Loaded on demand so its JSON stays out of the
 * first JS chunk — the card already waits for IndexedDB before naming a film.
 */
export async function loadBuiltinSampleList(): Promise<StoredList> {
  if (builtinSample) return builtinSample;
  builtinSampleLoading ??= Promise.all([
    import('../../lists/sample/dates.json'),
    import('../../lists/sample/titles.json'),
  ]).then(([dates, titles]) => {
    builtinSample = builtinSampleFrom(dates.default, titles.default);
    return builtinSample;
  });
  return builtinSampleLoading;
}

/** The latest-built of the stored lists, preferring `remembered` (from before one list per browser). */
export function pickYourList(stored: StoredList[], remembered: string | null): StoredList | null {
  const yours = stored.filter((l) => l.name !== SAMPLE_LIST_NAME && !l.isBuiltin);
  if (yours.length === 0) return null;
  const chosen = remembered ? yours.find((l) => l.name === remembered) : undefined;
  if (chosen) return chosen;
  return [...yours].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
}

/**
 * Your list, or null while you're on the sample. A browser holds one list; one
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

/** Saves your list in place of any other, with the other lists' hidden and added dates. */
export function saveYourList(list: StoredList, expectedRevision?: number): Promise<void> {
  return writeYourList(list, expectedRevision);
}

async function writeYourList(list: StoredList | null, expectedRevision?: number): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_LISTS, STORE_CACHE], 'readwrite');
      const lists = tx.objectStore(STORE_LISTS);
      const cache = tx.objectStore(STORE_CACHE);
      let conflict = false;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(conflict ? new ListChangedError() : tx.error);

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
        cache.put(current + 1, LIST_REVISION_KEY);
        if (list) lists.put(list);
        for (const key of keys.result) {
          if (typeof key === 'string' && key !== list?.name) {
            lists.delete(key);
            cache.delete(dateEditsKey(key));
          }
        }
      };
    });
  } finally {
    db.close();
  }
}

/** Forgets your list and its date edits: the sample shows again. */
export function clearYourList(): Promise<void> {
  return writeYourList(null);
}

function dateEditsKey(listName: string): string {
  return `dateEdits:${listName}`;
}

export async function loadDateEdits(listName: string): Promise<ListDateEdits> {
  try {
    const rec = await idbGet<ListDateEdits>(STORE_CACHE, dateEditsKey(listName));
    if (rec && typeof rec === 'object' && !Array.isArray(rec)) return rec;
  } catch {
    // private mode or missing store
  }
  return {};
}

export async function saveDateEdits(listName: string, edits: ListDateEdits): Promise<void> {
  const key = dateEditsKey(listName);
  if (Object.keys(edits).length === 0) {
    await idbDelete(STORE_CACHE, key);
    return;
  }
  await idbPut(STORE_CACHE, edits, key);
}
