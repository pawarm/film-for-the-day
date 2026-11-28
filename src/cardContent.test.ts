import { describe, expect, it } from 'vitest';
import { closestPick, dayFilms, hasExtras } from './cardContent';
import type { PickResult, ScoredReason } from './engine/types';

function reason(delta: number, kind = 'release'): ScoredReason {
  return {
    score: 10,
    delta,
    kind,
    role: null,
    person: null,
    confidence: 'high',
    text: 'Premiere',
    description: null,
    release_stage: null,
    date: '05-14',
    year: 1994,
    age: 30,
    isStrongRound: true,
  } as ScoredReason;
}

function film(id: string, deltas: number[]): PickResult {
  return {
    film: { id, title: id, year: 1994, type: 'movie', imdb_rating: 8, dates: [] },
    score: 10,
    reasons: deltas.map((d) => reason(d)),
    has_exact: deltas.includes(0),
  };
}

describe('a day with no film of its own', () => {
  it('shows no film, and offers the closest as a suggestion', () => {
    const picks = [film('Pulp Fiction', [1]), film('Heat', [-1])];
    expect(dayFilms(picks)).toEqual([]);
    expect(closestPick(picks)).toEqual({ pick: picks[0], delta: 1 });
    expect(hasExtras(picks)).toBe(false);
  });

  it('keeps its own films and suggests nothing when it has one', () => {
    const picks = [film('Heat', [0]), film('Pulp Fiction', [1])];
    expect(dayFilms(picks)).toBe(picks);
    expect(closestPick(picks)).toBeNull();
    expect(hasExtras(picks)).toBe(true);
  });

  it('suggests nothing when nothing is near', () => {
    expect(closestPick([])).toBeNull();
  });

  it('can hide details for a single film', () => {
    expect(hasExtras([film('Heat', [0])])).toBe(true);
  });
});
