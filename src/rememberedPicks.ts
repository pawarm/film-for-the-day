import scheduleVersion from 'virtual:schedule-version';
import type { HomeRegion } from './engine/region';
import type { PicksByYear, YearPicks } from './engine/schedule';
import type { TitleRecord } from './engine/types';
import { readPref, writePref } from './prefs';

/** This year and the two before it, which this year and last year are built from. */
const KEPT_YEARS = 3;

interface Remembered {
  /** The engine that picked them. */
  version: string;
  /** The films they were picked from. */
  list: string;
  homes: Partial<Record<HomeRegion, Record<number, YearPicks>>>;
}

/** A short fingerprint of the films, so a changed list does not reuse old picks. */
function fingerprint(films: TitleRecord[]): string {
  const text = JSON.stringify(films);
  // cyrb53: a fast 53-bit string hash.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ char, 2654435761);
    h2 = Math.imul(h2 ^ char, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${text.length.toString(36)}.${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

function read(list: string): Remembered | null {
  try {
    const saved = JSON.parse(readPref('schedulePicks') ?? 'null') as Remembered | null;
    return saved?.version === scheduleVersion &&
      saved.list === list &&
      typeof saved.homes === 'object' &&
      saved.homes
      ? saved
      : null;
  } catch {
    return null;
  }
}

/**
 * The picks this browser kept from your list's schedule in one home, and a way
 * to keep each year built. They count only for the same films and the same
 * engine, so a later visit builds this year from last year's picks instead of
 * every year since 2026. A browser holds one list, so one entry is kept.
 */
export function rememberedPicks(films: TitleRecord[], home: HomeRegion) {
  const list = fingerprint(films);
  const known: PicksByYear = read(list)?.homes[home] ?? {};
  const remember = (year: number, picks: YearPicks) => {
    const saved = read(list) ?? { version: scheduleVersion, list, homes: {} };
    const years = { ...saved.homes[home], [year]: picks };
    const latest = Math.max(...Object.keys(years).map(Number));
    saved.homes[home] = Object.fromEntries(
      Object.entries(years).filter(([kept]) => Number(kept) > latest - KEPT_YEARS)
    );
    // Storage may be full or blocked: the next visit then builds the years again.
    writePref('schedulePicks', JSON.stringify(saved));
  };
  return { known, remember };
}
