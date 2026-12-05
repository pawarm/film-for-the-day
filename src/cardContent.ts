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

/** An empty day can name a previous match that has already occurred. */
export function closestShown(
  picks: PickResult[],
  selected: CalDate,
  today: CalDate
): { pick: PickResult; delta: number } | null {
  if (dayFilms(picks).length > 0) return null;
  for (const pick of picks) {
    const past = pick.reasons.filter(
      (r) => r.delta < 0 && diffDays(addDays(selected, r.delta), today) <= 0
    );
    const match = displayReasons(past).find((r) => isKeptDate(r, pick.film));
    if (match) return { pick, delta: match.delta };
  }
  return null;
}

/** Whether the day has a film, so its links and further facts can be hidden. */
export function hasExtras(picks: PickResult[]): boolean {
  return dayFilms(picks).length > 0;
}
