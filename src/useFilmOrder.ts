import { useState } from 'react';
import { dayFilms, MAX_FILMS, rotationFilms } from './cardContent';
import type { PickResult } from './engine/types';
import { withViewTransition } from './viewTransition';

/** A film the card is not leading with. */
export interface OtherFilm {
  id: string;
  title: string;
}

/** Moves `list[index]` to the front and the front item into its slot. */
function tradeWithFirst<T>(list: T[], index: number): T[] {
  const next = [...list];
  [next[0], next[index]] = [next[index], next[0]];
  return next;
}

function inOrder<T>(items: T[], keyOf: (item: T) => string, order: string[]): T[] {
  const byKey = new Map(items.map((item) => [keyOf(item), item]));
  const known = order.flatMap((key) => byKey.get(key) ?? []);
  return [...known, ...items.filter((item) => !order.includes(keyOf(item)))];
}

/**
 * Which film leads the card. A link's film starts in front. Also rotates
 * to the next film, and the order resets when the day or list changes.
 */
export function useFilmOrder(picks: PickResult[], leadFilm: string | null, resetKey: string) {
  const [order, setOrder] = useState<string[] | undefined>(undefined);
  const [key, setKey] = useState(resetKey);
  // Drop a swap from the previous day before painting this one.
  let activeOrder = order;
  if (key !== resetKey) {
    setKey(resetKey);
    setOrder(undefined);
    activeOrder = undefined;
  }

  let top = rotationFilms(picks);
  if (leadFilm) {
    const named = dayFilms(picks).find((p) => p.film.id === leadFilm);
    if (named && !top.some((p) => p.film.id === leadFilm)) {
      top = [named, ...top].slice(0, MAX_FILMS);
    }
  }
  let films = activeOrder ? inOrder(top, (p) => p.film.id, activeOrder) : top;
  if (!activeOrder && leadFilm) {
    const index = films.findIndex((p) => p.film.id === leadFilm);
    if (index > 0) films = tradeWithFirst(films, index);
  }

  const shown = new Set(films.map((p) => p.film.id));
  const orderedPicks = films.length === 0 ? picks : [...films, ...picks.filter((p) => !shown.has(p.film.id))];
  const others: OtherFilm[] = films.slice(1).map((p) => ({ id: p.film.id, title: p.film.title }));

  /** The next film takes the headline; the one on screen goes to the back. */
  const nextFilm = () => {
    if (films.length < 2) return;
    const ids = films.map((p) => p.film.id);
    withViewTransition('film', () => setOrder([...ids.slice(1), ids[0]]));
  };

  /** The last film takes the headline; the rest shift back. */
  const prevFilm = () => {
    if (films.length < 2) return;
    const ids = films.map((p) => p.film.id);
    withViewTransition('film', () => setOrder([ids[ids.length - 1], ...ids.slice(0, -1)]));
  };

  return { picks: orderedPicks, others, nextFilm, prevFilm };
}
