import { hasPrimaryReason } from './engine/judgment';
import { displayReasons } from './engine/wording';
import type { PickResult, ScoredReason } from './engine/types';

/** At most this many films per day, and this many facts per film, the first one leading. */
export const MAX_FILMS = 3;
export const MAX_FACTS = 3;

/**
 * Facts for the card. Once the day itself has a fact, facts from the day
 * before or after stay off it: the line is about this day.
 */
export function cardFacts(reasons: ScoredReason[]): ScoredReason[] {
  const shown = displayReasons(reasons);
  const exact = shown.filter((r) => r.delta === 0);
  return (exact.length > 0 ? exact : shown).slice(0, MAX_FACTS);
}

/**
 * The films the card shows for its day. A day with no film of its own shows none,
 * rather than borrowing one from the day before or after.
 */
export function dayFilms(picks: PickResult[]): PickResult[] {
  return picks.some((p) => p.has_exact) ? picks : [];
}

/**
 * Films Also can rotate: the day's lead, then other films that also have a
 * primary reason. A voice actor's birthday can put a film on the day; it
 * should not be offered next to a premiere.
 */
export function rotationFilms(picks: PickResult[]): PickResult[] {
  const exact = dayFilms(picks);
  const lead = exact[0];
  if (!lead) return [];
  return [lead, ...exact.slice(1).filter(hasPrimaryReason)].slice(0, MAX_FILMS);
}

/** The film the card leads with, or null when the day has none of its own. */
export function leadOf(picks: PickResult[]): PickResult | null {
  return dayFilms(picks).slice(0, MAX_FILMS)[0] ?? null;
}

/** On a day with no film of its own, the best film from a day next to it, and how far away. */
export function closestPick(picks: PickResult[]): { pick: PickResult; delta: number } | null {
  if (dayFilms(picks).length > 0 || picks.length === 0) return null;
  const pick = picks[0];
  const delta = (displayReasons(pick.reasons)[0] ?? pick.reasons[0])?.delta;
  return delta ? { pick, delta } : null;
}

/** Whether the day has a film, so its links and further facts can be hidden. */
export function hasExtras(picks: PickResult[]): boolean {
  return dayFilms(picks).length > 0;
}
