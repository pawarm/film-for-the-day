import premises from '../data/overrides/film_premises.json';
import { addDays, diffDays, type CalDate } from './engine/calendar';
import { creditByline } from './engine/credits';
import { hasPrimaryReason, isKeptDate } from './engine/judgment';
import { cleanFilmLabel } from './engine/titleLabels';
import { displayReasons, nearDayTag, reasonClue, reasonSentence } from './engine/wording';
import type { PickResult, ScoredReason, TitleRecord } from './engine/types';

/** At most this many facts per film, the first one leading. */
const MAX_FACTS = 3;
const filmPremises: Partial<Record<string, string>> = premises;

export function filmPremise(film: Pick<TitleRecord, 'id' | 'plot'>): string {
  const curated = filmPremises[film.id];
  if (typeof curated === 'string') return curated;
  return typeof film.plot === 'string' ? film.plot.trim() : '';
}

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

/** Tells one fact apart from the others on a card. */
export function factKey(r: ScoredReason): string {
  return `${r.kind}|${r.date ?? ''}|${r.delta}|${r.person ?? ''}`;
}

/** One line of a sealed ticket's clue, with the small tag of a nearby day. */
export interface TicketClue {
  key: string;
  tag: string | null;
  text: string;
}

type FilmNames = Pick<TitleRecord, 'title' | 'original_title' | 'title_pl'>;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** True when the text names the film by any of its titles, as a whole word. */
function namesFilm(text: string, film: FilmNames): boolean {
  return [film.title, film.original_title, cleanFilmLabel(film.title_pl)].some((name) => {
    const title = name?.trim();
    if (!title) return false;
    const word = `(?<![\\p{L}\\p{N}])${escapeRegExp(title)}(?![\\p{L}\\p{N}])`;
    return new RegExp(word, 'iu').test(text);
  });
}

/**
 * What a sealed ticket says before the reveal: the card's own reasons, people and
 * occasions included, so the clue points at the film. A reason that would name the
 * film ("It's Groundhog Day, which the film is about.") gives way to a plain clue
 * about the same kind of date. A wildcard has no reasons to tell.
 */
export function ticketClues(pick: PickResult, isToday: boolean): TicketClue[] {
  if (pick.kind === 'wildcard') return [];
  const clues: TicketClue[] = [];
  for (const r of cardFacts(pick.reasons, pick.film)) {
    const sentence = reasonSentence(r, { isToday });
    const clue = namesFilm(sentence, pick.film)
      ? { key: factKey(r), tag: null, text: reasonClue(r) }
      : { key: factKey(r), tag: nearDayTag(r, { isToday }), text: sentence };
    if (!clues.some((shown) => shown.text === clue.text)) clues.push(clue);
  }
  return clues;
}

/** The year and director a sealed ticket offers as a further hint, without the title. */
export function ticketByline(film: Pick<TitleRecord, 'year' | 'directors'>): string | null {
  const parts = [film.year ? String(film.year) : null, creditByline(film.directors)];
  return parts.filter(Boolean).join(' · ') || null;
}

/** Old and shared picks still need an exact reason unless marked as a scheduled fallback. */
export function dayFilms(picks: PickResult[]): PickResult[] {
  return picks.filter((pick) => pick.kind !== undefined || hasPrimaryReason(pick));
}

/** The film the card leads with, or null when the day has none of its own. */
export function leadOf(picks: PickResult[]): PickResult | null {
  return dayFilms(picks)[0] ?? null;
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
