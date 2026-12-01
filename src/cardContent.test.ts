import { describe, expect, it } from 'vitest';
import { cardFacts, closestPick, dayFilms, hasExtras, leadOf, rotationFilms } from './cardContent';
import type { PickResult, ScoredReason } from './engine/types';

function reason(delta: number, kind = 'premiere'): ScoredReason {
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
    expect(dayFilms(picks).map((p) => p.film.id)).toEqual(['Heat']);
    expect(leadOf(picks)?.film.id).toBe('Heat');
    expect(closestPick(picks)).toBeNull();
    expect(hasExtras(picks)).toBe(true);
  });

  it('leaves a supporting voice birthday off the card and suggests the nearby premiere', () => {
    const trivia = film('Cinderella', [0]);
    trivia.film.cast = ['Ilene Woods', 'Luis van Rooten'];
    trivia.reasons[0] = {
      ...trivia.reasons[0],
      kind: 'birth',
      role: 'voice',
      person: 'Luis van Rooten',
    };
    const near = film('Heat', [1]);
    const picks = [trivia, near];
    expect(dayFilms(picks)).toEqual([]);
    expect(leadOf(picks)).toBeNull();
    expect(closestPick(picks)).toEqual({ pick: near, delta: 1 });
    expect(hasExtras(picks)).toBe(false);
  });

  it('leads with nothing when the day has no film of its own', () => {
    expect(leadOf([film('Pulp Fiction', [1])])).toBeNull();
  });

  it('suggests nothing when nothing is near', () => {
    expect(closestPick([])).toBeNull();
  });

  it('can hide details for a single film', () => {
    expect(hasExtras([film('Heat', [0])])).toBe(true);
  });
});

describe('Also rotation', () => {
  it('keeps the lead and other films with a premiere, and skips a voice birthday', () => {
    const heat = film('Heat', [0]);
    heat.reasons[0].kind = 'premiere';
    const pulp = film('Pulp Fiction', [0]);
    pulp.reasons[0].kind = 'premiere';
    const cinderella = film('Cinderella', [0]);
    cinderella.film.cast = ['Ilene Woods', 'Luis van Rooten'];
    cinderella.reasons[0] = { ...cinderella.reasons[0], kind: 'birth', role: 'voice', person: 'Luis van Rooten' };
    expect(rotationFilms([heat, pulp, cinderella]).map((p) => p.film.id)).toEqual(['Heat', 'Pulp Fiction']);
  });

  it('does not put a supporting voice birthday on the card even when it is the only match', () => {
    const cinderella = film('Cinderella', [0]);
    cinderella.film.cast = ['Ilene Woods', 'Luis van Rooten'];
    cinderella.reasons[0] = {
      ...cinderella.reasons[0],
      kind: 'birth',
      role: 'voice',
      person: 'Luis van Rooten',
    };
    expect(rotationFilms([cinderella])).toEqual([]);
  });
});

describe('facts on the card', () => {
  it('keeps facts from the day itself once it has one', () => {
    const reasons = [reason(0, 'death'), reason(1, 'birth'), reason(0, 'event')];
    reasons[0].person = 'Wolfgang Amadeus Mozart';
    reasons[0].score = 36;
    reasons[1].person = 'Tom Hulce';
    reasons[2].person = 'Wolfgang Amadeus Mozart';
    reasons[2].score = 58;
    reasons[2].description = 'Mozart died on 5 December 1791.';
    expect(cardFacts(reasons, { directors: [], cast: [] }).map((r) => r.kind)).toEqual(['event']);
  });

  it('keeps a nearby fact when the day has nothing of its own', () => {
    expect(cardFacts([reason(1)], { directors: [], cast: [] }).map((r) => r.delta)).toEqual([1]);
  });

  it('drops a supporting voice birthday once the day has a premiere', () => {
    const premiere = reason(0, 'premiere');
    const voice = {
      ...reason(0, 'birth'),
      role: 'voice',
      person: 'Luis van Rooten',
    };
    expect(
      cardFacts([premiere, voice], { directors: [], cast: ['Ilene Woods', 'Luis van Rooten'] }).map(
        (r) => r.kind
      )
    ).toEqual(['premiere']);
  });
});
