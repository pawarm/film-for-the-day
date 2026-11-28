import { displayReasons } from './engine/pick';
import type { PickResult } from './engine/types';

/** At most this many films per day, and this many facts per film, the first one leading. */
export const MAX_FILMS = 3;
export const MAX_FACTS = 3;

/** Whether the day has anything that "Hide extras" would hide. */
export function hasExtras(picks: PickResult[]): boolean {
  const top = picks.slice(0, MAX_FILMS);
  if (top.length > 1) return true;
  return top.length === 1 && displayReasons(top[0].reasons).length > 1;
}
