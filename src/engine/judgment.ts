/**
 * Which dates earn a sentence: a premiere, a story or themed day, a director,
 * or a lead. Supporting voices, writers, and the rest of the crew are left out.
 */
import { isReleaseKind } from './region';
import type { DateEntry, PickResult, TitleRecord } from './types';

/** Kinds that are a reason to watch, without a person attached. */
export const PRIMARY_KINDS = new Set([
  'premiere',
  'release_pl',
  'release_us',
  'release_gb',
  'release_imdb',
  'story',
  'event',
  'thematic',
  'holiday',
]);

/** On-screen leads: the first three billed. A voice counts only as the star. */
const LEAD_CAST = 3;

export interface PersonDate {
  kind: string;
  role?: string | null;
  person?: string | null;
  source?: string | null;
}

/**
 * A date that can pick the film the way the card prefers: a premiere, a story
 * or themed day, a director, an on-screen lead, or the first-billed voice.
 */
export function isPrimaryDate(
  item: PersonDate,
  film: Pick<TitleRecord, 'directors' | 'cast'>
): boolean {
  if (PRIMARY_KINDS.has(item.kind) || isReleaseKind(item.kind)) return true;
  if (item.kind !== 'birth' && item.kind !== 'death') return false;
  if (!item.person) return false;
  if (item.role === 'director') return true;
  if (item.role === 'cast') {
    return (film.cast ?? []).slice(0, LEAD_CAST).includes(item.person);
  }
  // Animated films: the star is heard, not seen.
  if (item.role === 'voice') return film.cast?.[0] === item.person;
  return false;
}

/**
 * A date the product keeps: a primary reason, or one someone added by hand.
 * Trivia from the build (supporting voices, writers, composers, …) is dropped.
 */
export function isKeptDate(
  item: PersonDate,
  film: Pick<TitleRecord, 'directors' | 'cast'>
): boolean {
  return item.source === 'user' || isPrimaryDate(item, film);
}

/** Whether this pick has a kept reason on the day itself. */
export function hasPrimaryReason(pick: PickResult): boolean {
  return pick.reasons.some((r) => r.delta === 0 && isKeptDate(r, pick.film));
}

/** The date shown for a collapsed premiere group: the strongest wording. */
export function representativeDate(items: DateEntry[]): DateEntry {
  if (items.length === 1) return items[0];
  const visible = items.filter((d) => !d.hidden);
  const pool = visible.length > 0 ? visible : items;
  return pool.reduce((best, d) => (releaseRank(d) > releaseRank(best) ? d : best));
}

function releaseRank(d: DateEntry): number {
  if (d.kind === 'premiere') return 3;
  if (d.kind === 'release_imdb') return 1;
  return 2;
}
