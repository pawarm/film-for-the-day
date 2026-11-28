import { displayReasons } from './engine/wording';
import type { PickResult } from './engine/types';

/** At most this many films per day, and this many facts per film, the first one leading. */
export const MAX_FILMS = 3;
export const MAX_FACTS = 3;

/**
 * The films the card shows for its day. A day with no film of its own shows none,
 * rather than borrowing one from the day before or after.
 */
export function dayFilms(picks: PickResult[]): PickResult[] {
  return picks.some((p) => p.has_exact) ? picks : [];
}

/** On a day with no film of its own, the best film from a day next to it, and how far away. */
export function closestPick(picks: PickResult[]): { pick: PickResult; delta: number } | null {
  if (dayFilms(picks).length > 0 || picks.length === 0) return null;
  const pick = picks[0];
  const delta = (displayReasons(pick.reasons)[0] ?? pick.reasons[0])?.delta;
  return delta ? { pick, delta } : null;
}

/** Whether the day has anything that "Hide extras" would hide. */
export function hasExtras(picks: PickResult[]): boolean {
  const top = dayFilms(picks).slice(0, MAX_FILMS);
  if (top.length > 1) return true;
  return top.length === 1 && displayReasons(top[0].reasons).length > 1;
}
