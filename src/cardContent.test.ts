import { describe, expect, it } from 'vitest';
import {
  cardFacts,
  closestShown,
  dayFilms,
  leadOf,
  ticketByline,
  ticketClues,
} from './cardContent';
import type { CalDate } from './engine/calendar';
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

const TODAY: CalDate = { year: 2026, month: 12, day: 3 };

function film(id: string, deltas: number[]): PickResult {
  return {
    film: { id, title: id, year: 1994, type: 'movie', imdb_rating: 8, dates: [] },
    score: 10,
    reasons: deltas.map((d) => reason(d)),
    has_exact: deltas.includes(0),
  };
}

describe('a day with no film of its own', () => {
  it('suggests a past match even when a future match ranks first', () => {
    const picks = [film('Pulp Fiction', [1]), film('Heat', [-1])];
    expect(dayFilms(picks)).toEqual([]);
    expect(closestShown(picks, TODAY, TODAY)).toEqual({ pick: picks[1], delta: -1 });
  });

  it('keeps its own films and suggests nothing when it has one', () => {
    const picks = [film('Heat', [0]), film('Pulp Fiction', [1])];
    expect(dayFilms(picks).map((p) => p.film.id)).toEqual(['Heat']);
    expect(leadOf(picks)?.film.id).toBe('Heat');
    expect(closestShown(picks, TODAY, TODAY)).toBeNull();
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
    const near = film('Heat', [-1]);
    const picks = [trivia, near];
    expect(dayFilms(picks)).toEqual([]);
    expect(leadOf(picks)).toBeNull();
    expect(closestShown(picks, TODAY, TODAY)).toEqual({ pick: near, delta: -1 });
  });

  it('leaves the day empty when the only match is in the future', () => {
    const picks = [film('Pulp Fiction', [1])];
    expect(leadOf(picks)).toBeNull();
    expect(closestShown(picks, TODAY, TODAY)).toBeNull();
  });

  it('suggests nothing when nothing is near', () => {
    expect(closestShown([], TODAY, TODAY)).toBeNull();
  });

  it('keeps a neighbor that is today or earlier', () => {
    const picks = [film('Godzilla Minus One', [-1])];
    expect(closestShown(picks, TODAY, TODAY)).toEqual({ pick: picks[0], delta: -1 });
    // 2 December, looking at 1 December: still not after 3 December.
    expect(closestShown(picks, { year: 2026, month: 12, day: 2 }, TODAY)).toEqual({
      pick: picks[0],
      delta: -1,
    });
  });

  it('omits a later match even when that date has already passed', () => {
    const picks = [film('Heat', [1])];
    expect(closestShown(picks, { year: 2026, month: 12, day: 1 }, TODAY)).toBeNull();
  });

  it('keeps the previous match for the same film when it also matches later', () => {
    const both = film('Heat', [1, -1]);
    expect(closestShown([both], TODAY, TODAY)).toEqual({ pick: both, delta: -1 });
  });

  it('hides a previous match if it is still after today', () => {
    const picks = [film('Heat', [-1])];
    expect(closestShown(picks, { year: 2026, month: 12, day: 5 }, TODAY)).toBeNull();
  });
});

describe('daily candidates', () => {
  it('keeps the lead and other films with a premiere, and skips a voice birthday', () => {
    const heat = film('Heat', [0]);
    heat.reasons[0].kind = 'premiere';
    const pulp = film('Pulp Fiction', [0]);
    pulp.reasons[0].kind = 'premiere';
    const cinderella = film('Cinderella', [0]);
    cinderella.film.cast = ['Ilene Woods', 'Luis van Rooten'];
    cinderella.reasons[0] = {
      ...cinderella.reasons[0],
      kind: 'birth',
      role: 'voice',
      person: 'Luis van Rooten',
    };
    expect(dayFilms([heat, pulp, cinderella]).map((p) => p.film.id)).toEqual([
      'Heat',
      'Pulp Fiction',
    ]);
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
    expect(dayFilms([cinderella])).toEqual([]);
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

describe('a sealed ticket’s clue', () => {
  function ticket(title: string, reasons: ScoredReason[], extra: Partial<PickResult['film']> = {}) {
    return {
      film: { id: 'tt1', title, year: 1983, type: 'movie', dates: [], ...extra },
      score: 10,
      reasons,
      has_exact: reasons.some((r) => r.delta === 0),
    } satisfies PickResult;
  }

  it('tells the card’s own reason, the people in it included', () => {
    const birth = { ...reason(0, 'birth'), role: 'director', person: 'Brian De Palma', age: 86 };
    const clues = ticketClues(ticket('Scarface', [birth], { directors: ['Brian De Palma'] }), true);
    expect(clues.map((c) => c.text)).toEqual([
      'Brian De Palma, who directed it, was born 86 years ago today.',
    ]);
    expect(clues[0].tag).toBeNull();
  });

  it('says a past date’s reason for that date', () => {
    const [clue] = ticketClues(ticket('Scarface', [{ ...reason(0), age: 43 }]), false);
    expect(clue.text).toBe('Premiered 43 years ago on this day.');
  });

  it('keeps the small tag of a nearby day', () => {
    const [clue] = ticketClues(ticket('Scarface', [{ ...reason(-1), age: 43 }]), true);
    expect(clue.tag).toBe('Yesterday');
    expect(clue.text).not.toContain('Scarface');
  });

  it('gives way to a plain clue when the reason would name the film', () => {
    const occasion = {
      ...reason(0, 'thematic'),
      description: 'Groundhog Day',
      match: { by: 'about' as const, on: 'Groundhog Day' },
    };
    const clues = ticketClues(ticket('Groundhog Day', [occasion]), true);
    expect(clues.map((c) => c.text)).toEqual([
      'The film fits a special occasion on today’s calendar.',
    ]);
  });

  it('checks the original and local titles too, as whole words', () => {
    const story = {
      ...reason(0, 'story'),
      description: 'Tony Montana arrives in Miami, as Człowiek z blizną begins.',
    };
    const named = ticketClues(ticket('Scarface', [story], { title_pl: 'Człowiek z blizną' }), true);
    expect(named[0].text).toBe('Part of its story takes place on this date.');

    const grant = { ...reason(0, 'birth'), role: 'cast', person: 'Cary Grant', age: 122 };
    const [inside] = ticketClues(ticket('Ran', [grant], { cast: ['Cary Grant'] }), true);
    expect(inside.text).toBe('Cary Grant, who appears in it, was born 122 years ago today.');
  });

  it('has no reasons for a wildcard', () => {
    expect(ticketClues({ ...ticket('Scarface', []), kind: 'wildcard' }, true)).toEqual([]);
  });

  it('offers the year and up to two directors, without the title', () => {
    expect(ticketByline({ year: 1983, directors: ['Brian De Palma'] })).toBe(
      '1983 · Brian De Palma'
    );
    expect(ticketByline({ year: 2002, directors: ['Fernando Meirelles', 'Kátia Lund'] })).toBe(
      '2002 · Fernando Meirelles, Kátia Lund'
    );
    expect(ticketByline({ year: null, directors: [] })).toBeNull();
  });
});
