import { addDays, diffDays, type CalDate } from './engine/calendar';
import { hasPrimaryReason, isKeptDate } from './engine/judgment';
import { displayReasons } from './engine/wording';
import type { PickResult, ScoredReason, TitleRecord } from './engine/types';

/** At most this many films per day, and this many facts per film, the first one leading. */
export const MAX_FILMS = 3;
export const MAX_FACTS = 3;

/**
 * Facts for the card: primary reasons only. Once the day itself has a fact,
 * facts from the day before or after stay off it: the line is about this day.
 */
export function cardFacts(
  reasons: ScoredReason[],
  film: Pick<TitleRecord, 'directors' | 'cast'>
): ScoredReason[] {
  const shown = displayReasons(reasons).filter((r) => isKeptDate(r, film));
  const exact = shown.filter((r) => r.delta === 0);
  return (exact.length > 0 ? exact : shown).slice(0, MAX_FACTS);
}

/**
 * The films the card shows for its day: those with a primary reason on the
 * day itself. Trivia stays in the list; it does not occupy the card. A day
 * with none of its own shows none, rather than borrowing one from next door.
 */
export function dayFilms(picks: PickResult[]): PickResult[] {
  return picks.filter(hasPrimaryReason);
}

/**
 * Films Also can rotate: the day's lead, then other films that also have a
 * primary reason on the day.
 */
export function rotationFilms(picks: PickResult[]): PickResult[] {
  return dayFilms(picks).slice(0, MAX_FILMS);
}

/** The film the card leads with, or null when the day has none of its own. */
export function leadOf(picks: PickResult[]): PickResult | null {
  return dayFilms(picks).slice(0, MAX_FILMS)[0] ?? null;
}

interface NearbyFilm {
  pick: PickResult;
  delta: number;
}

/**
 * Nearby films on an empty day, best first. One film per neighboring day:
 * the first ranked pick that has a kept reason on that day.
 */
function nearbyFilms(picks: PickResult[]): NearbyFilm[] {
  if (dayFilms(picks).length > 0 || picks.length === 0) return [];
  const found: NearbyFilm[] = [];
  const seen = new Set<number>();
  for (const pick of picks) {
    const nearby = displayReasons(pick.reasons).filter(
      (r) => r.delta !== 0 && isKeptDate(r, pick.film)
    );
    for (const reason of nearby) {
      if (seen.has(reason.delta)) continue;
      seen.add(reason.delta);
      found.push({ pick, delta: reason.delta });
    }
  }
  return found;
}

/** True when `selected` shifted by `delta` falls after the real today. */
function isAfterToday(selected: CalDate, delta: number, today: CalDate): boolean {
  return diffDays(addDays(selected, delta), today) > 0;
}

/** On a day with no film of its own, the best nearby film with a primary reason, and how far away. */
export function closestPick(picks: PickResult[]): NearbyFilm | null {
  return nearbyFilms(picks)[0] ?? null;
}

/**
 * The nearby film an empty day may name. A day after the real today stays
 * unnamed. When the best neighbor is still ahead, the other neighboring day
 * is used if that day is today or earlier.
 */
export function closestShown(
  picks: PickResult[],
  selected: CalDate,
  today: CalDate
): NearbyFilm | null {
  const nearby = nearbyFilms(picks);
  const ranked = nearby[0];
  if (!ranked) return null;
  if (!isAfterToday(selected, ranked.delta, today)) return ranked;
  return (
    nearby.find((item) => item !== ranked && !isAfterToday(selected, item.delta, today)) ?? null
  );
}

/** Whether the day has a film, so its links and further facts can be hidden. */
export function hasExtras(picks: PickResult[]): boolean {
  return dayFilms(picks).length > 0;
}
